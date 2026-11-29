import React, {
  useEffect,
  useMemo,
  useState,
} from "react";

import {
  ActivityIndicator,
  Alert,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from "react-native";

import { useRouter } from "expo-router";
import { onAuthStateChanged } from "firebase/auth";

import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  runTransaction,
  serverTimestamp,
  where,
} from "firebase/firestore";

import * as Print from "expo-print";
import * as Sharing from "expo-sharing";

import { auth, db } from "../firebase/firebase";
import PagoQRMobile from "../components/PagoQRMobile";

import {
  obtenerPersonalizacion,
} from "../services/personalizacionService";

// =====================================================
// TIPOS
// =====================================================

type Paciente = {
  id: string;
  pacienteId: string;
  nombres: string;
  apellidos: string;
  ci: string;
  telefono: string;
};

type Analisis = {
  analisisId?: string;
  nombre?: string;
  tipo?: string;
  precio?: number;
  cantidad?: number;
};

type Solicitud = {
  id: string;
  solicitudId: string;
  pacienteId: string;
  laboratorioId: string;
  estado: string;
  total: number;
  analisis: Analisis[];
};

type Venta = {
  id: string;
  ventaId: string;
  solicitudId: string;
  ordenId: string;
  pacienteId: string;
  laboratorioId: string;
  metodoPago: string;
  total: number;
  usuarioId: string;
  usuarioNombre: string;
  fecha: any;
  estado: string;
  analisis: Analisis[];
};

type Usuario = {
  uid: string;
  rol: string;
  laboratorioId: string;
  nombre: string;
};

type Laboratorio = {
  id: string;
  nombre: string;
  ciudad: string;
  direccion: string;
  telefono: string;
  correo: string;
  logoUrl: string;
};

type DatosPDF = {
  venta: Venta;
  paciente: Paciente | null;
  nombrePaciente: string;
  usuario: string;
  laboratorio: Laboratorio;
  analisis: Analisis[];
};

// =====================================================
// COLORES
// =====================================================

const C = {
  primario: "#2563EB",
  primarioOscuro: "#1D4ED8",
  celeste: "#0284C7",
  fondo: "#F3F7FB",
  blanco: "#FFFFFF",
  texto: "#0F172A",
  secundario: "#64748B",
  borde: "#E2E8F0",
  verde: "#15803D",
  rojo: "#DC2626",
};

// =====================================================
// FUNCIONES AUXILIARES
// =====================================================

function texto(valor: any): string {
  if (
    valor === null ||
    valor === undefined ||
    typeof valor === "object"
  ) {
    return "";
  }

  return String(valor).trim();
}

function primerTexto(...valores: any[]): string {
  for (const valor of valores) {
    const resultado = texto(valor);

    if (resultado) {
      return resultado;
    }
  }

  return "";
}

function normalizar(valor: any): string {
  return texto(valor)
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function numero(valor: any): number {
  const n = Number(valor ?? 0);

  return Number.isFinite(n) ? n : 0;
}

function dinero(valor: any): string {
  return numero(valor)
    .toFixed(2)
    .replace(".", ",");
}

function obtenerFecha(valor: any): Date | null {
  if (!valor) return null;

  try {
    if (typeof valor.toDate === "function") {
      return valor.toDate();
    }

    if (typeof valor.seconds === "number") {
      return new Date(valor.seconds * 1000);
    }

    const fecha = new Date(valor);

    return Number.isNaN(fecha.getTime())
      ? null
      : fecha;
  } catch {
    return null;
  }
}

function fechaVisible(valor: any): string {
  const fecha = obtenerFecha(valor);

  if (!fecha) return "Sin fecha";

  return fecha.toLocaleString("es-BO");
}

function fechaISO(valor: any): string {
  const fecha = obtenerFecha(valor);

  if (!fecha) return "";

  const anio = fecha.getFullYear();

  const mes = String(
    fecha.getMonth() + 1
  ).padStart(2, "0");

  const dia = String(
    fecha.getDate()
  ).padStart(2, "0");

  return `${anio}-${mes}-${dia}`;
}

function fechaValida(valor: string): boolean {
  if (!valor) return true;

  if (!/^\d{4}-\d{2}-\d{2}$/.test(valor)) {
    return false;
  }

  const fecha = new Date(`${valor}T12:00:00`);

  return (
    !Number.isNaN(fecha.getTime()) &&
    fechaISO(fecha) === valor
  );
}

function nombreCompleto(datos: any): string {
  return [
    primerTexto(
      datos?.nombre,
      datos?.nombres
    ),
    primerTexto(
      datos?.apellido,
      datos?.apellidos
    ),
  ]
    .filter(Boolean)
    .join(" ");
}

function escaparHTML(valor: any): string {
  return texto(valor)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function mostrarHTML(valor: any): string {
  return escaparHTML(
    texto(valor) || "No registrado"
  );
}

function metodoVisible(valor: string): string {
  switch (normalizar(valor)) {
    case "qr":
      return "QR";

    case "efectivo":
      return "EFECTIVO";

    case "transferencia":
      return "TRANSFERENCIA";

    case "tarjeta":
      return "TARJETA";

    default:
      return texto(valor).toUpperCase() || "-";
  }
}

function estadoVisible(valor: string): string {
  const estado = normalizar(valor);

  if (
    estado === "pagada" ||
    estado === "pagado"
  ) {
    return "PAGADA";
  }

  return texto(valor).toUpperCase() || "-";
}

function mensajeError(error: any): string {
  if (error?.code === "permission-denied") {
    return "No tienes permisos suficientes para realizar esta operación.";
  }

  return (
    error?.message ||
    "No se pudo completar la operación."
  );
}

// =====================================================
// OBTENER TELÉFONO DEL PACIENTE
// =====================================================

function telefonoPaciente(datos: any): string {
  const contacto =
    datos?.contacto &&
    typeof datos.contacto === "object"
      ? datos.contacto
      : {};

  const personales =
    datos?.datosPersonales &&
    typeof datos.datosPersonales === "object"
      ? datos.datosPersonales
      : {};

  return primerTexto(
    datos?.telefono,
    datos?.telefonoContacto,
    datos?.telefonoCelular,
    datos?.celular,
    datos?.numeroTelefono,
    datos?.numeroCelular,
    datos?.telefonoMovil,
    datos?.movil,
    datos?.whatsapp,
    contacto.telefono,
    contacto.celular,
    personales.telefono,
    personales.celular
  );
}

// =====================================================
// LABORATORIO
// =====================================================

function laboratorioVacio(id: string): Laboratorio {
  return {
    id,
    nombre: "",
    ciudad: "",
    direccion: "",
    telefono: "",
    correo: "",
    logoUrl: "",
  };
}

// =====================================================
// CONVERTIR DATOS DE FIRESTORE
// =====================================================

function convertirLaboratorio(
  id: string,
  datos: any
): Laboratorio {
  const configuracion =
    datos?.configuracion &&
    typeof datos.configuracion === "object"
      ? datos.configuracion
      : {};

  const personalizacion =
    datos?.personalizacion &&
    typeof datos.personalizacion === "object"
      ? datos.personalizacion
      : {};

  const contacto =
    datos?.contacto &&
    typeof datos.contacto === "object"
      ? datos.contacto
      : {};

  const generales =
    datos?.datosGenerales &&
    typeof datos.datosGenerales === "object"
      ? datos.datosGenerales
      : {};

  // La ciudad y la dirección son datos diferentes.
  // No sustituimos una por la otra.

  const ciudad = primerTexto(
    datos?.ciudad,
    datos?.municipio,
    configuracion.ciudad,
    generales.ciudad,
    datos?.ubicacion
  );

  const direccion = primerTexto(
    datos?.direccion,
    datos?.direccionCompleta,
    datos?.direccionExacta,
    datos?.direccionLaboratorio,
    datos?.direccionFisica,
    datos?.domicilio,
    datos?.calle,
    configuracion.direccion,
    contacto.direccion,
    generales.direccion,
    personalizacion.direccion
  );

  return {
    id,

    nombre: primerTexto(
      datos?.nombreVisible,
      datos?.nombre,
      datos?.nombreLaboratorio,
      personalizacion.nombreVisible,
      configuracion.nombreVisible,
      configuracion.nombre,
      generales.nombre
    ),

    ciudad,

    direccion,

    telefono: primerTexto(
      datos?.telefono,
      datos?.celular,
      datos?.telefonoLaboratorio,
      datos?.numeroTelefono,
      configuracion.telefono,
      contacto.telefono,
      generales.telefono
    ),

    correo: primerTexto(
      datos?.email,
      datos?.correo,
      datos?.correoElectronico,
      configuracion.email,
      contacto.email,
      generales.email
    ),

    logoUrl: primerTexto(
      datos?.logoUrl,
      datos?.logoURL,
      datos?.logo,
      personalizacion.logoUrl,
      personalizacion.logo,
      configuracion.logoUrl,
      generales.logoUrl
    ),
  };
}

function combinarLaboratorio(
  principal: Laboratorio,
  adicional: Laboratorio
): Laboratorio {
  return {
    id: principal.id || adicional.id,

    nombre:
      principal.nombre ||
      adicional.nombre,

    ciudad:
      principal.ciudad ||
      adicional.ciudad,

    direccion:
      principal.direccion ||
      adicional.direccion,

    telefono:
      principal.telefono ||
      adicional.telefono,

    correo:
      principal.correo ||
      adicional.correo,

    logoUrl:
      principal.logoUrl ||
      adicional.logoUrl,
  };
}

// =====================================================
// HTML DEL COMPROBANTE
// =====================================================

function crearHTMLComprobante(
  datos: DatosPDF
): string {
  const {
    venta,
    paciente,
    nombrePaciente,
    usuario,
    laboratorio,
    analisis,
  } = datos;

  const filas = analisis
    .map((item) => {
      const cantidad = Math.max(
        1,
        numero(item.cantidad || 1)
      );

      const precio = numero(item.precio);
      const subtotal = cantidad * precio;

      return `
        <tr>
          <td>
            ${mostrarHTML(item.nombre || item.tipo)}
          </td>

          <td class="derecha">
            Bs ${dinero(precio)}
          </td>

          <td class="centro">
            ${cantidad}
          </td>

          <td class="derecha">
            Bs ${dinero(subtotal)}
          </td>
        </tr>
      `;
    })
    .join("");

  const logoUrl = texto(laboratorio.logoUrl);

  const logoValido =
    /^https?:\/\//i.test(logoUrl) ||
    /^data:image\/(png|jpeg|jpg|webp);base64,/i.test(
      logoUrl
    );

  const logo = logoValido
    ? `
      <div class="logo">
        <img
          src="${escaparHTML(logoUrl)}"
          alt="Logo del laboratorio"
        />
      </div>
    `
    : `
      <div class="logo logo-default">
        &#129514;
      </div>
    `;

  // ===================================================
  // DATOS INSTITUCIONALES
  // ===================================================

  const ciudadHTML = laboratorio.ciudad
    ? `
      <div class="detalle-laboratorio">
        ${escaparHTML(laboratorio.ciudad)}
      </div>
    `
    : "";

  const direccionHTML = laboratorio.direccion
    ? `
      <div class="detalle-laboratorio">
        Dirección: ${escaparHTML(laboratorio.direccion)}
      </div>
    `
    : `
      <div class="detalle-laboratorio">
        Dirección: No registrada
      </div>
    `;

  return `
<!DOCTYPE html>
<html lang="es">

<head>

<meta charset="UTF-8" />

<meta
  name="viewport"
  content="width=device-width, initial-scale=1.0"
/>

<title>Comprobante de venta</title>

<style>

@page {
  size: A4;
  margin: 12mm 13mm 14mm 13mm;
}

* {
  box-sizing: border-box;
}

html,
body {
  margin: 0;
  padding: 0;
  background: #ffffff;
}

body {
  color: #334155;
  font-family: Arial, Helvetica, sans-serif;
  font-size: 10px;
  line-height: 1.45;
  -webkit-print-color-adjust: exact;
  print-color-adjust: exact;
}

.barra-superior {
  height: 13px;
  background: #2563eb;
  margin-bottom: 23px;
}

.contenedor {
  padding: 0 3px;
}

.encabezado {
  display: flex;
  align-items: flex-start;
  gap: 25px;
  background: #f5f8fc;
  border: 1px solid #dbe5f0;
  border-radius: 10px;
  min-height: 126px;
  padding: 16px 24px;
  margin-bottom: 16px;
}

.logo {
  width: 95px;
  height: 105px;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
}

.logo img {
  max-width: 100%;
  max-height: 100%;
  object-fit: contain;
}

.logo-default {
  background: #dbeafe;
  border-radius: 8px;
  font-size: 34px;
}

.datos-laboratorio {
  flex: 1;
}

.nombre-laboratorio {
  color: #2563eb;
  font-size: 17px;
  font-weight: 800;
  margin-bottom: 10px;
}

.detalle-laboratorio {
  color: #475569;
  font-size: 10px;
  line-height: 1.6;
}

.titulo-principal {
  background: #2563eb;
  color: #ffffff;
  border-radius: 8px;
  padding: 15px;
  text-align: center;
  font-size: 16px;
  font-weight: 800;
  margin-bottom: 30px;
}

.tabla-datos {
  width: 100%;
  border-collapse: collapse;
  table-layout: fixed;
  margin-bottom: 30px;
}

.tabla-datos td {
  border: 1px solid #dbe5f0;
  padding: 11px 13px;
  font-size: 10px;
  word-wrap: break-word;
}

.tabla-datos .etiqueta {
  background: #f0f3f8;
  font-weight: 800;
}

.tabla-datos .valor {
  background: #ffffff;
}

.titulo-seccion {
  border-left: 11px solid #2563eb;
  background: #eaf2f8;
  color: #2563eb;
  padding: 12px 16px;
  font-weight: 800;
  font-size: 12px;
  border-radius: 0 8px 8px 0;
  margin: 35px 0 15px;
}

.tabla-analisis {
  width: 100%;
  border-collapse: collapse;
  table-layout: fixed;
}

.tabla-analisis th {
  background: #2563eb;
  color: #ffffff;
  border: 1px solid #dbe5f0;
  padding: 13px;
  text-align: left;
  font-size: 11px;
}

.tabla-analisis td {
  border: 1px solid #dbe5f0;
  padding: 13px;
  font-size: 11px;
}

.tabla-analisis tbody tr:nth-child(odd) {
  background: #f5f8fc;
}

.centro {
  text-align: center;
}

.derecha {
  text-align: right;
}

.total-contenedor {
  display: flex;
  justify-content: flex-end;
  margin-top: 35px;
}

.total {
  min-width: 250px;
  background: #eaf2f8;
  color: #2563eb;
  padding: 22px;
  border-radius: 10px;
  text-align: right;
  font-size: 17px;
  font-weight: 800;
}

.pie {
  border-top: 1px solid #dbe5f0;
  margin-top: 105px;
  padding-top: 12px;
  display: flex;
  justify-content: space-between;
  color: #64748b;
  font-size: 9px;
}

.pie-final {
  margin-top: 12px;
  color: #64748b;
  text-align: center;
  font-size: 9px;
}

@media print {
  .encabezado,
  .titulo-principal,
  .titulo-seccion,
  .tabla-analisis th,
  .total {
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
}

</style>

</head>

<body>

<div class="barra-superior"></div>

<div class="contenedor">

  <!-- LABORATORIO -->

  <div class="encabezado">

    ${logo}

    <div class="datos-laboratorio">

      <div class="nombre-laboratorio">
        ${mostrarHTML(laboratorio.nombre)}
      </div>

      ${ciudadHTML}

      ${direccionHTML}

      <div class="detalle-laboratorio">
        Tel.: ${mostrarHTML(laboratorio.telefono)}
      </div>

      <div class="detalle-laboratorio">
        ${mostrarHTML(laboratorio.correo)}
      </div>

    </div>

  </div>

  <!-- TÍTULO -->

  <div class="titulo-principal">
    COMPROBANTE DE VENTA
  </div>

  <!-- PACIENTE -->

  <table class="tabla-datos">

    <colgroup>
      <col style="width:14%">
      <col style="width:38%">
      <col style="width:13%">
      <col style="width:35%">
    </colgroup>

    <tr>
      <td class="etiqueta">PACIENTE</td>

      <td class="valor">
        ${mostrarHTML(nombrePaciente)}
      </td>

      <td class="etiqueta">FECHA</td>

      <td class="valor">
        ${mostrarHTML(fechaVisible(venta.fecha))}
      </td>
    </tr>

    <tr>
      <td class="etiqueta">CI</td>

      <td class="valor">
        ${mostrarHTML(paciente?.ci)}
      </td>

      <td class="etiqueta">TELÉFONO</td>

      <td class="valor">
        ${mostrarHTML(paciente?.telefono)}
      </td>
    </tr>

  </table>

  <!-- INFORMACIÓN DE LA VENTA -->

  <div class="titulo-seccion">
    INFORMACIÓN DE LA VENTA
  </div>

  <table class="tabla-datos">

    <colgroup>
      <col style="width:24%">
      <col style="width:76%">
    </colgroup>

    <tr>
      <td class="etiqueta">MÉTODO DE PAGO</td>

      <td class="valor">
        ${mostrarHTML(metodoVisible(venta.metodoPago))}
      </td>
    </tr>

    <tr>
      <td class="etiqueta">ESTADO</td>

      <td class="valor">
        ${mostrarHTML(estadoVisible(venta.estado))}
      </td>
    </tr>

    <tr>
      <td class="etiqueta">FECHA</td>

      <td class="valor">
        ${mostrarHTML(fechaVisible(venta.fecha))}
      </td>
    </tr>

    <tr>
      <td class="etiqueta">USUARIO</td>

      <td class="valor">
        ${mostrarHTML(usuario)}
      </td>
    </tr>

  </table>

  <!-- DETALLE DE ANÁLISIS -->

  <div class="titulo-seccion">
    DETALLE DE ANÁLISIS
  </div>

  <table class="tabla-analisis">

    <colgroup>
      <col style="width:40%">
      <col style="width:20%">
      <col style="width:16%">
      <col style="width:24%">
    </colgroup>

    <thead>
      <tr>
        <th>ANÁLISIS</th>
        <th>PRECIO</th>
        <th>CANTIDAD</th>
        <th>SUBTOTAL</th>
      </tr>
    </thead>

    <tbody>

      ${
        filas ||
        `
          <tr>
            <td colspan="4" class="centro">
              Sin análisis registrados
            </td>
          </tr>
        `
      }

    </tbody>

  </table>

  <!-- TOTAL -->

  <div class="total-contenedor">

    <div class="total">
      TOTAL: Bs ${dinero(venta.total)}
    </div>

  </div>

  <!-- PIE -->

  <div class="pie">

    <span>
      ${mostrarHTML(laboratorio.nombre)}
    </span>

    <span>
      Página 1 de 1
    </span>

  </div>

  <div class="pie-final">
    Documento generado por el Sistema de Laboratorio Clínico
  </div>

</div>

</body>
</html>
`;
}

// =====================================================
// IMPRIMIR PDF
// =====================================================

async function imprimirComprobante(
  html: string
): Promise<void> {
  if (Platform.OS === "web") {
    if (typeof window === "undefined") {
      throw new Error(
        "No se puede abrir el comprobante."
      );
    }

    const ventana = window.open(
      "",
      "_blank",
      "width=1000,height=850"
    );

    if (!ventana) {
      throw new Error(
        "El navegador bloqueó la ventana. Permite las ventanas emergentes."
      );
    }

    ventana.document.open();
    ventana.document.write(html);
    ventana.document.close();

    const imprimir = () => {
      ventana.focus();
      ventana.print();
    };

    if (
      ventana.document.readyState ===
      "complete"
    ) {
      setTimeout(imprimir, 350);
    } else {
      ventana.onload = imprimir;
    }

    return;
  }

  const archivo = await Print.printToFileAsync({
    html,
  });

  const disponible = await Sharing.isAvailableAsync();

  if (disponible) {
    await Sharing.shareAsync(archivo.uri, {
      mimeType: "application/pdf",
      dialogTitle: "Comprobante de venta",
      UTI: "com.adobe.pdf",
    });
  } else {
    await Print.printAsync({ html });
  }
}

// =====================================================
// PANTALLA PRINCIPAL
// =====================================================

export default function VentasScreen() {
  const router = useRouter();

  const { width } = useWindowDimensions();
  const esPantallaGrande = width >= 800;

  const [usuario, setUsuario] =
    useState<Usuario | null>(null);

  const [laboratorio, setLaboratorio] =
    useState<Laboratorio>(
      laboratorioVacio("")
    );

  const [nombresUsuarios, setNombresUsuarios] =
    useState<Record<string, string>>({});

  const [pacientes, setPacientes] =
    useState<Paciente[]>([]);

  const [solicitudes, setSolicitudes] =
    useState<Solicitud[]>([]);

  const [ventas, setVentas] =
    useState<Venta[]>([]);

  const [cargando, setCargando] =
    useState(true);

  const [actualizando, setActualizando] =
    useState(false);

  const [guardando, setGuardando] =
    useState(false);

  const [generandoPDF, setGenerandoPDF] =
    useState("");

  const [error, setError] =
    useState("");

  // FILTROS

  const [busqueda, setBusqueda] =
    useState("");

  const [fechaDesde, setFechaDesde] =
    useState("");

  const [fechaHasta, setFechaHasta] =
    useState("");

  const [pacienteFiltro, setPacienteFiltro] =
    useState("");

  const [usuarioFiltro, setUsuarioFiltro] =
    useState("");

  const [mostrarPacientes, setMostrarPacientes] =
    useState(false);

  // REGISTRO DE VENTA

  const [busquedaSolicitud, setBusquedaSolicitud] =
    useState("");

  const [
    solicitudSeleccionadaId,
    setSolicitudSeleccionadaId,
  ] = useState("");

  const [metodoPago, setMetodoPago] =
    useState("efectivo");

  const [
    pagoQRConfirmado,
    setPagoQRConfirmado,
  ] = useState(false);

  const [ventaDetalle, setVentaDetalle] =
    useState<Venta | null>(null);

  const puedeRegistrar =
    normalizar(usuario?.rol) === "recepcionista";

  // ===================================================
  // AUTENTICACIÓN
  // ===================================================

  useEffect(() => {
    let activo = true;

    const cancelar = onAuthStateChanged(
      auth,
      async (firebaseUser) => {
        if (!activo) return;

        if (!firebaseUser) {
          setUsuario(null);
          setCargando(false);
          setError("Debes iniciar sesión.");
          return;
        }

        try {
          setCargando(true);
          setError("");

          const usuarioSnap = await getDoc(
            doc(db, "usuarios", firebaseUser.uid)
          );

          if (!activo) return;

          if (!usuarioSnap.exists()) {
            throw new Error(
              "No se encontró tu usuario en Firestore."
            );
          }

          const datos = usuarioSnap.data();

          if (datos.activo !== true) {
            throw new Error(
              "Tu usuario está inactivo."
            );
          }

          const rol = normalizar(datos.rol);

          if (
            rol !== "administrador" &&
            rol !== "recepcionista"
          ) {
            throw new Error(
              "No tienes autorización para acceder a Ventas."
            );
          }

          const laboratorioId = texto(
            datos.laboratorioId
          );

          if (!laboratorioId) {
            throw new Error(
              "Tu usuario no tiene laboratorio asignado."
            );
          }

          const usuarioActual: Usuario = {
            uid: firebaseUser.uid,
            rol,
            laboratorioId,
            nombre:
              nombreCompleto(datos) ||
              texto(firebaseUser.displayName) ||
              "Usuario",
          };

          setUsuario(usuarioActual);

          setNombresUsuarios((anteriores) => ({
            ...anteriores,
            [firebaseUser.uid]: usuarioActual.nombre,
          }));

          await Promise.all([
            cargarDatos(laboratorioId),
            cargarLaboratorio(laboratorioId),
          ]);
        } catch (e: any) {
          if (activo) {
            setError(mensajeError(e));
          }
        } finally {
          if (activo) {
            setCargando(false);
          }
        }
      }
    );

    return () => {
      activo = false;
      cancelar();
    };
  }, []);

  // ===================================================
  // CARGAR LABORATORIO
  // ===================================================

  async function cargarLaboratorio(
    laboratorioId: string
  ): Promise<Laboratorio> {
    let resultado = laboratorioVacio(laboratorioId);

    // Obtener datos a través del servicio existente.

    try {
      const personalizacion =
        await obtenerPersonalizacion(laboratorioId);

      if (personalizacion) {
        resultado = combinarLaboratorio(
          resultado,
          {
            id: laboratorioId,

            nombre: primerTexto(
              personalizacion.nombreVisible,
              personalizacion.nombre
            ),

            ciudad: "",

            direccion: texto(
              personalizacion.direccion
            ),

            telefono: texto(
              personalizacion.telefono
            ),

            correo: texto(
              personalizacion.email
            ),

            logoUrl: texto(
              personalizacion.logoUrl
            ),
          }
        );
      }
    } catch {
      // Se utilizará la lectura directa.
    }

    // Leer todos los datos del documento del laboratorio.

    try {
      const snapshot = await getDoc(
        doc(db, "laboratorios", laboratorioId)
      );

      if (snapshot.exists()) {
        const datos = snapshot.data();

        const laboratorioFirestore =
          convertirLaboratorio(
            snapshot.id,
            datos
          );

        resultado = combinarLaboratorio(
          resultado,
          laboratorioFirestore
        );

        // Si existe una dirección más completa
        // en Firestore, utilizarla.

        resultado.direccion = primerTexto(
          datos.direccionCompleta,
          datos.direccionExacta,
          datos.direccion,
          resultado.direccion
        );

        resultado.ciudad = primerTexto(
          datos.ciudad,
          datos.municipio,
          datos.ubicacion,
          resultado.ciudad
        );
      }
    } catch {
      // Se conservan los datos ya recuperados.
    }

    setLaboratorio(resultado);

    return resultado;
  }

  // ===================================================
  // NOMBRES DE USUARIOS
  // ===================================================

  async function cargarNombresUsuarios(
    listaVentas: Venta[]
  ) {
    const mapa: Record<string, string> = {};

    listaVentas.forEach((venta) => {
      if (
        venta.usuarioId &&
        venta.usuarioNombre
      ) {
        mapa[venta.usuarioId] =
          venta.usuarioNombre;
      }
    });

    const ids = Array.from(
      new Set(
        listaVentas
          .map((venta) => venta.usuarioId)
          .filter(Boolean)
      )
    );

    const pendientes = ids.filter(
      (id) => !mapa[id]
    );

    const resultados = await Promise.allSettled(
      pendientes.map(async (id) => {
        const snapshot = await getDoc(
          doc(db, "usuarios", id)
        );

        return {
          id,
          nombre: snapshot.exists()
            ? nombreCompleto(snapshot.data())
            : "",
        };
      })
    );

    resultados.forEach((resultado) => {
      if (
        resultado.status === "fulfilled" &&
        resultado.value.nombre
      ) {
        mapa[resultado.value.id] =
          resultado.value.nombre;
      }
    });

    setNombresUsuarios((anteriores) => ({
      ...anteriores,
      ...mapa,
    }));
  }

  // ===================================================
  // CARGAR FIRESTORE
  // ===================================================

  async function cargarDatos(
    laboratorioId: string
  ) {
    const [
      pacientesSnap,
      solicitudesSnap,
      ventasSnap,
    ] = await Promise.all([
      getDocs(
        query(
          collection(db, "pacientes"),
          where(
            "laboratorioId",
            "==",
            laboratorioId
          )
        )
      ),

      getDocs(
        query(
          collection(db, "solicitudes"),
          where(
            "laboratorioId",
            "==",
            laboratorioId
          )
        )
      ),

      getDocs(
        query(
          collection(db, "ventas"),
          where(
            "laboratorioId",
            "==",
            laboratorioId
          )
        )
      ),
    ]);

    // PACIENTES

    const pacientesLista: Paciente[] =
      pacientesSnap.docs.map((item) => {
        const datos = item.data();

        return {
          id: item.id,

          pacienteId: primerTexto(
            datos.pacienteId,
            item.id
          ),

          nombres: primerTexto(
            datos.nombres,
            datos.nombre
          ),

          apellidos: primerTexto(
            datos.apellidos,
            datos.apellido
          ),

          ci: primerTexto(
            datos.ci,
            datos.carnet
          ),

          telefono: telefonoPaciente(datos),
        };
      });

    // SOLICITUDES

    const solicitudesLista: Solicitud[] =
      solicitudesSnap.docs.map((item) => {
        const datos = item.data();

        return {
          id: item.id,

          solicitudId: primerTexto(
            datos.solicitudId,
            item.id
          ),

          pacienteId: texto(datos.pacienteId),

          laboratorioId: texto(
            datos.laboratorioId
          ),

          estado: texto(
            datos.estado || "pendiente"
          ),

          total: numero(
            datos.total ?? datos.montoTotal
          ),

          analisis: Array.isArray(datos.analisis)
            ? datos.analisis
            : [],
        };
      });

    // VENTAS

    const ventasLista: Venta[] =
      ventasSnap.docs.map((item) => {
        const datos = item.data();

        return {
          id: item.id,

          ventaId: primerTexto(
            datos.ventaId,
            item.id
          ),

          solicitudId: texto(
            datos.solicitudId
          ),

          ordenId: texto(datos.ordenId),

          pacienteId: texto(
            datos.pacienteId
          ),

          laboratorioId: texto(
            datos.laboratorioId
          ),

          metodoPago: primerTexto(
            datos.metodoPago,
            datos.metodo_pago
          ),

          total: numero(
            datos.total ?? datos.montoTotal
          ),

          usuarioId: primerTexto(
            datos.usuarioId,
            datos.empleadoId,
            datos.registradoPor
          ),

          usuarioNombre: primerTexto(
            datos.usuarioNombre,
            datos.nombreUsuario,
            datos.registradoPorNombre
          ),

          fecha:
            datos.fecha ||
            datos.fechaCreacion ||
            datos.createdAt ||
            null,

          estado: texto(
            datos.estado || "pagada"
          ),

          analisis: Array.isArray(datos.analisis)
            ? datos.analisis
            : [],
        };
      });

    ventasLista.sort((a, b) => {
      const fechaA =
        obtenerFecha(a.fecha)?.getTime() || 0;

      const fechaB =
        obtenerFecha(b.fecha)?.getTime() || 0;

      return fechaB - fechaA;
    });

    setPacientes(pacientesLista);
    setSolicitudes(solicitudesLista);
    setVentas(ventasLista);

    void cargarNombresUsuarios(ventasLista);
  }

  // ===================================================
  // ACTUALIZAR
  // ===================================================

  async function actualizar() {
    if (!usuario) return;

    try {
      setActualizando(true);

      await Promise.all([
        cargarDatos(usuario.laboratorioId),
        cargarLaboratorio(usuario.laboratorioId),
      ]);
    } catch (e: any) {
      Alert.alert(
        "Error",
        mensajeError(e)
      );
    } finally {
      setActualizando(false);
    }
  }

  // ===================================================
  // PACIENTES
  // ===================================================

  function obtenerPaciente(
    pacienteId: string
  ): Paciente | undefined {
    return pacientes.find(
      (item) =>
        item.id === pacienteId ||
        item.pacienteId === pacienteId
    );
  }

  function nombrePaciente(
    pacienteId: string
  ): string {
    const paciente = obtenerPaciente(pacienteId);

    if (!paciente) {
      return "Paciente no encontrado";
    }

    return [
      paciente.nombres,
      paciente.apellidos,
    ]
      .filter(Boolean)
      .join(" ");
  }

  function ciPaciente(
    pacienteId: string
  ): string {
    return obtenerPaciente(pacienteId)?.ci || "-";
  }

  // ===================================================
  // NOMBRE DE USUARIO
  // ===================================================

  function nombreUsuarioVenta(
    venta: Venta
  ): string {
    return (
      venta.usuarioNombre ||
      nombresUsuarios[venta.usuarioId] ||
      (
        usuario?.uid === venta.usuarioId
          ? usuario.nombre
          : ""
      ) ||
      "No disponible"
    );
  }

  // ===================================================
  // SOLICITUDES PENDIENTES
  // ===================================================

  const solicitudesPendientes = useMemo(
    () =>
      solicitudes.filter(
        (item) =>
          normalizar(item.estado) === "pendiente"
      ),
    [solicitudes]
  );

  const solicitudesFiltradas = useMemo(() => {
    const buscar = normalizar(busquedaSolicitud);

    return solicitudesPendientes.filter((item) => {
      const paciente = pacientes.find(
        (p) =>
          p.id === item.pacienteId ||
          p.pacienteId === item.pacienteId
      );

      const nombre = normalizar(paciente?.nombres);
      const apellido = normalizar(paciente?.apellidos);
      const ci = normalizar(paciente?.ci);

      return (
        !buscar ||
        nombre.includes(buscar) ||
        apellido.includes(buscar) ||
        `${nombre} ${apellido}`.includes(buscar) ||
        ci.includes(buscar) ||
        normalizar(item.id).includes(buscar)
      );
    });
  }, [
    solicitudesPendientes,
    pacientes,
    busquedaSolicitud,
  ]);

  const solicitudSeleccionada = solicitudes.find(
    (item) => item.id === solicitudSeleccionadaId
  );

  useEffect(() => {
    setPagoQRConfirmado(false);
  }, [
    solicitudSeleccionadaId,
    solicitudSeleccionada?.total,
  ]);

  // ===================================================
  // FILTROS DE VENTAS
  // ===================================================

  const ventasFiltradas = useMemo(() => {
    const buscar = normalizar(busqueda);
    const buscarUsuario = normalizar(usuarioFiltro);

    return ventas.filter((venta) => {
      const paciente = pacientes.find(
        (item) =>
          item.id === venta.pacienteId ||
          item.pacienteId === venta.pacienteId
      );

      const nombre = normalizar(paciente?.nombres);
      const apellido = normalizar(paciente?.apellidos);
      const ci = normalizar(paciente?.ci);

      const coincideBusqueda =
        !buscar ||
        nombre.includes(buscar) ||
        apellido.includes(buscar) ||
        `${nombre} ${apellido}`.includes(buscar) ||
        ci.includes(buscar);

      const coincidePaciente =
        !pacienteFiltro ||
        venta.pacienteId === pacienteFiltro;

      const nombreRegistrador = normalizar(
        nombreUsuarioVenta(venta)
      );

      const coincideUsuario =
        !buscarUsuario ||
        nombreRegistrador.includes(buscarUsuario);

      const fechaVenta = fechaISO(venta.fecha);

      const coincideDesde =
        !fechaDesde ||
        fechaVenta >= fechaDesde;

      const coincideHasta =
        !fechaHasta ||
        fechaVenta <= fechaHasta;

      return (
        coincideBusqueda &&
        coincidePaciente &&
        coincideUsuario &&
        coincideDesde &&
        coincideHasta
      );
    });
  }, [
    ventas,
    pacientes,
    busqueda,
    pacienteFiltro,
    usuarioFiltro,
    fechaDesde,
    fechaHasta,
    nombresUsuarios,
    usuario,
  ]);

  // ===================================================
  // REGISTRAR VENTA
  // ===================================================

  async function registrarVenta() {
    if (!usuario || !puedeRegistrar) {
      Alert.alert(
        "Sin permiso",
        "Solo Recepcionista puede registrar ventas."
      );
      return;
    }

    if (!solicitudSeleccionada) {
      Alert.alert(
        "Selecciona una solicitud",
        "Debes elegir una solicitud pendiente."
      );
      return;
    }

    if (
      metodoPago === "qr" &&
      !pagoQRConfirmado
    ) {
      Alert.alert(
        "Pago QR pendiente",
        "Primero verifica que el dinero fue recibido."
      );
      return;
    }

    if (guardando) return;

    try {
      setGuardando(true);

      const solicitudRef = doc(
        db,
        "solicitudes",
        solicitudSeleccionada.id
      );

      const ventaRef = doc(
        collection(db, "ventas")
      );

      // La orden se conserva para uso interno.

      const ordenRef = doc(
        collection(db, "ordenes")
      );

      await runTransaction(
        db,
        async (transaccion) => {
          const solicitudSnap =
            await transaccion.get(solicitudRef);

          if (!solicitudSnap.exists()) {
            throw new Error(
              "La solicitud no existe."
            );
          }

          const datos = solicitudSnap.data();

          if (
            texto(datos.laboratorioId) !==
            usuario.laboratorioId
          ) {
            throw new Error(
              "La solicitud pertenece a otro laboratorio."
            );
          }

          if (
            normalizar(datos.estado) !==
            "pendiente"
          ) {
            throw new Error(
              "Esta solicitud ya no está pendiente."
            );
          }

          const analisis = Array.isArray(
            datos.analisis
          )
            ? datos.analisis
            : [];

          const total = numero(
            datos.total ?? datos.montoTotal
          );

          if (!analisis.length) {
            throw new Error(
              "La solicitud no contiene análisis."
            );
          }

          if (total <= 0) {
            throw new Error(
              "El total debe ser mayor a cero."
            );
          }

          const pacienteId = texto(
            datos.pacienteId
          );

          // CREAR VENTA

          transaccion.set(ventaRef, {
            ventaId: ventaRef.id,
            solicitudId: solicitudRef.id,
            ordenId: ordenRef.id,

            pacienteId,
            laboratorioId: usuario.laboratorioId,

            usuarioId: usuario.uid,
            empleadoId: usuario.uid,
            usuarioNombre: usuario.nombre,

            metodoPago,
            analisis,
            total,
            montoTotal: total,

            estado: "pagada",
            fecha: serverTimestamp(),
            fechaCreacion: serverTimestamp(),

            ...(metodoPago === "qr"
              ? {
                  pagoQRVerificado: true,
                  pagoQRVerificadoPor: usuario.uid,
                  pagoQRVerificadoEn:
                    serverTimestamp(),
                }
              : {}),
          });

          // CREAR ORDEN INTERNA

          transaccion.set(ordenRef, {
            ordenId: ordenRef.id,
            solicitudId: solicitudRef.id,
            ventaId: ventaRef.id,

            pacienteId,
            laboratorioId: usuario.laboratorioId,

            analisis,
            total,
            estado: "pendiente",
            fecha: serverTimestamp(),
            fechaCreacion: serverTimestamp(),
          });

          // ACTUALIZAR SOLICITUD

          transaccion.update(solicitudRef, {
            estado: "pagada",
            ventaId: ventaRef.id,
            ordenId: ordenRef.id,
            fechaPago: serverTimestamp(),
          });
        }
      );

      setSolicitudSeleccionadaId("");
      setBusquedaSolicitud("");
      setMetodoPago("efectivo");
      setPagoQRConfirmado(false);

      await cargarDatos(usuario.laboratorioId);

      Alert.alert(
        "Venta registrada",
        "La venta fue registrada correctamente."
      );
    } catch (e: any) {
      Alert.alert(
        "Error",
        mensajeError(e)
      );
    } finally {
      setGuardando(false);
    }
  }

  // ===================================================
  // PACIENTE ACTUALIZADO
  // ===================================================

  async function obtenerPacienteActualizado(
    pacienteId: string
  ): Promise<Paciente | null> {
    const local = obtenerPaciente(pacienteId);

    if (local?.telefono) {
      return local;
    }

    const documentoId = local?.id || pacienteId;

    try {
      const snapshot = await getDoc(
        doc(db, "pacientes", documentoId)
      );

      if (snapshot.exists()) {
        const datos = snapshot.data();

        return {
          id: snapshot.id,

          pacienteId: primerTexto(
            datos.pacienteId,
            snapshot.id
          ),

          nombres: primerTexto(
            datos.nombres,
            datos.nombre,
            local?.nombres
          ),

          apellidos: primerTexto(
            datos.apellidos,
            datos.apellido,
            local?.apellidos
          ),

          ci: primerTexto(
            datos.ci,
            datos.carnet,
            local?.ci
          ),

          telefono: primerTexto(
            telefonoPaciente(datos),
            local?.telefono
          ),
        };
      }
    } catch {
      // Utilizar los datos locales.
    }

    return local || null;
  }

  // ===================================================
  // GENERAR PDF
  // ===================================================

  async function generarComprobante(venta: Venta) {
    if (generandoPDF) return;

    try {
      setGenerandoPDF(venta.id);

      const solicitud = solicitudes.find(
        (item) =>
          item.id === venta.solicitudId ||
          item.solicitudId === venta.solicitudId
      );

      const analisis = venta.analisis.length
        ? venta.analisis
        : solicitud?.analisis || [];

      const paciente =
        await obtenerPacienteActualizado(
          venta.pacienteId
        );

      const nombrePacientePDF = paciente
        ? [
            paciente.nombres,
            paciente.apellidos,
          ]
            .filter(Boolean)
            .join(" ")
        : nombrePaciente(venta.pacienteId);

      // Cargar el laboratorio completo, incluida
      // la dirección guardada en Firestore.

      const laboratorioPDF =
        await cargarLaboratorio(
          venta.laboratorioId
        );

      let nombreUsuario =
        nombreUsuarioVenta(venta);

      if (
        nombreUsuario === "No disponible" &&
        venta.usuarioId
      ) {
        try {
          const snapshot = await getDoc(
            doc(
              db,
              "usuarios",
              venta.usuarioId
            )
          );

          if (snapshot.exists()) {
            nombreUsuario =
              nombreCompleto(snapshot.data()) ||
              "No disponible";
          }
        } catch {
          // Se conserva la información existente.
        }
      }

      const html = crearHTMLComprobante({
        venta,
        paciente,

        nombrePaciente: nombrePacientePDF,

        usuario: nombreUsuario,
        laboratorio: laboratorioPDF,
        analisis,
      });

      await imprimirComprobante(html);
    } catch (e: any) {
      Alert.alert(
        "Error al generar PDF",
        mensajeError(e)
      );
    } finally {
      setGenerandoPDF("");
    }
  }

  // ===================================================
  // CARGANDO
  // ===================================================

  if (cargando) {
    return (
      <View style={styles.centrado}>
        <ActivityIndicator
          size="large"
          color={C.primario}
        />

        <Text style={styles.cargandoTexto}>
          Cargando gestión de ventas...
        </Text>
      </View>
    );
  }

  // ===================================================
  // ERROR
  // ===================================================

  if (error || !usuario) {
    return (
      <View style={styles.centrado}>
        <Text style={styles.errorTitulo}>
          No se pudo abrir Ventas
        </Text>

        <Text style={styles.errorTexto}>
          {error || "No hay una sesión activa."}
        </Text>

        <Pressable
          style={styles.botonAzul}
          onPress={() => router.back()}
        >
          <Text style={styles.botonBlanco}>
            Volver
          </Text>
        </Pressable>
      </View>
    );
  }

  // ===================================================
  // INTERFAZ PRINCIPAL
  // ===================================================

  return (
    <View style={styles.pantalla}>
      <ScrollView
        contentContainerStyle={[
          styles.contenido,
          esPantallaGrande &&
            styles.contenidoGrande,
        ]}
        refreshControl={
          <RefreshControl
            refreshing={actualizando}
            onRefresh={actualizar}
          />
        }
        keyboardShouldPersistTaps="handled"
      >
        {/* ENCABEZADO */}

        <View style={styles.encabezado}>
          <Pressable
            onPress={() => router.back()}
          >
            <Text style={styles.volver}>
              ← Volver
            </Text>
          </Pressable>

          <Text style={styles.etiquetaSuperior}>
            VENTAS Y PAGOS
          </Text>

          <Text style={styles.titulo}>
            Gestión de ventas
          </Text>

          <Text style={styles.subtitulo}>
            Registra las ventas de solicitudes
            pendientes y genera comprobantes
            para los pacientes.
          </Text>
        </View>

        {/* ESTADÍSTICAS */}

        <View style={styles.estadisticas}>
          <View style={styles.estadistica}>
            <Text style={styles.estadisticaEtiqueta}>
              VENTAS
            </Text>

            <Text style={styles.estadisticaNumero}>
              {ventas.length}
            </Text>
          </View>

          <View style={styles.estadistica}>
            <Text style={styles.estadisticaEtiqueta}>
              SOLICITUDES PENDIENTES
            </Text>

            <Text style={styles.estadisticaNumero}>
              {solicitudesPendientes.length}
            </Text>
          </View>

          <View style={styles.estadistica}>
            <Text style={styles.estadisticaEtiqueta}>
              RESULTADOS FILTRADOS
            </Text>

            <Text style={styles.estadisticaNumero}>
              {ventasFiltradas.length}
            </Text>
          </View>
        </View>

        {/* REGISTRAR VENTA */}

        {puedeRegistrar && (
          <View style={styles.tarjeta}>
            <Text style={styles.seccionTitulo}>
              Registrar venta
            </Text>

            <Text style={styles.descripcion}>
              Selecciona una solicitud pendiente
              para registrar el pago.
            </Text>

            <Text style={styles.label}>
              Buscar solicitud pendiente
            </Text>

            <TextInput
              style={styles.input}
              value={busquedaSolicitud}
              onChangeText={setBusquedaSolicitud}
              placeholder="Nombre, apellido, CI o código..."
              placeholderTextColor="#94A3B8"
            />

            {solicitudesFiltradas.length === 0 ? (
              <Text style={styles.sinResultadosTexto}>
                No hay solicitudes pendientes.
              </Text>
            ) : (
              solicitudesFiltradas.map((solicitud) => (
                <Pressable
                  key={solicitud.id}
                  style={[
                    styles.solicitud,

                    solicitudSeleccionadaId ===
                      solicitud.id &&
                      styles.solicitudActiva,
                  ]}
                  onPress={() => {
                    setSolicitudSeleccionadaId(
                      solicitud.id
                    );

                    setPagoQRConfirmado(false);
                  }}
                >
                  <Text style={styles.ventaPaciente}>
                    {nombrePaciente(
                      solicitud.pacienteId
                    )}
                  </Text>

                  <Text style={styles.dato}>
                    CI: {ciPaciente(
                      solicitud.pacienteId
                    )}
                  </Text>

                  <Text style={styles.dato}>
                    Solicitud: {
                      solicitud.solicitudId
                    }
                  </Text>

                  <Text style={styles.ventaTotal}>
                    Bs {dinero(solicitud.total)}
                  </Text>

                  <Text style={styles.seleccionarTexto}>
                    {solicitudSeleccionadaId ===
                    solicitud.id
                      ? "✓ Seleccionada"
                      : "Seleccionar"}
                  </Text>
                </Pressable>
              ))
            )}

            {/* DETALLE DE SOLICITUD */}

            {solicitudSeleccionada && (
              <View style={styles.detalleSolicitud}>
                <Text style={styles.seccionTitulo}>
                  Detalle de solicitud
                </Text>

                {solicitudSeleccionada.analisis.map(
                  (item, index) => (
                    <View
                      key={`${
                        item.analisisId || index
                      }`}
                      style={styles.analisisFila}
                    >
                      <Text style={styles.analisisNombre}>
                        {item.nombre ||
                          item.tipo ||
                          "Análisis"}
                      </Text>

                      <Text style={styles.analisisPrecio}>
                        Bs{" "}
                        {dinero(
                          numero(item.precio) *
                            numero(item.cantidad || 1)
                        )}
                      </Text>
                    </View>
                  )
                )}

                <Text style={styles.totalFinal}>
                  Total: Bs{" "}
                  {dinero(solicitudSeleccionada.total)}
                </Text>

                <Text style={styles.label}>
                  Método de pago
                </Text>

                <View style={styles.metodos}>
                  {[
                    "efectivo",
                    "qr",
                    "transferencia",
                  ].map((metodo) => (
                    <Pressable
                      key={metodo}
                      style={[
                        styles.metodo,
                        metodoPago === metodo &&
                          styles.metodoActivo,
                      ]}
                      onPress={() => {
                        setMetodoPago(metodo);
                        setPagoQRConfirmado(false);
                      }}
                    >
                      <Text
                        style={[
                          styles.metodoTexto,
                          metodoPago === metodo &&
                            styles.metodoTextoActivo,
                        ]}
                      >
                        {metodo.toUpperCase()}
                      </Text>
                    </Pressable>
                  ))}
                </View>

                {/* QR */}

                {metodoPago === "qr" && (
                  <PagoQRMobile
                    key={`${usuario.laboratorioId}-${solicitudSeleccionada.id}`}
                    laboratorioId={
                      usuario.laboratorioId
                    }
                    total={numero(
                      solicitudSeleccionada.total
                    )}
                    onConfirmar={
                      setPagoQRConfirmado
                    }
                  />
                )}

                {/* REGISTRAR PAGO */}

                <Pressable
                  style={[
                    styles.botonRegistrar,

                    (
                      guardando ||
                      (
                        metodoPago === "qr" &&
                        !pagoQRConfirmado
                      )
                    ) &&
                      styles.deshabilitado,
                  ]}
                  disabled={
                    guardando ||
                    (
                      metodoPago === "qr" &&
                      !pagoQRConfirmado
                    )
                  }
                  onPress={registrarVenta}
                >
                  {guardando ? (
                    <ActivityIndicator
                      color="#FFFFFF"
                    />
                  ) : (
                    <Text style={styles.botonBlanco}>
                      Registrar pago
                    </Text>
                  )}
                </Pressable>

                {metodoPago === "qr" &&
                  !pagoQRConfirmado && (
                    <Text style={styles.advertencia}>
                      Verifica que el pago QR
                      fue recibido antes de
                      registrar la venta.
                    </Text>
                  )}
              </View>
            )}
          </View>
        )}

        {/* HISTORIAL */}

        <View style={styles.tarjeta}>
          <Text style={styles.seccionTitulo}>
            Historial de ventas
          </Text>

          <Text style={styles.descripcion}>
            Consulta las ventas por fecha,
            paciente, nombre, apellido, CI
            o usuario.
          </Text>

          <Text style={styles.label}>
            Buscar paciente
          </Text>

          <TextInput
            style={styles.input}
            value={busqueda}
            onChangeText={setBusqueda}
            placeholder="Nombre, apellido o CI..."
            placeholderTextColor="#94A3B8"
          />

          <Text style={styles.resultados}>
            Resultados encontrados: {
              ventasFiltradas.length
            }
          </Text>

          <Text style={styles.label}>
            Desde (AAAA-MM-DD)
          </Text>

          <TextInput
            style={styles.input}
            value={fechaDesde}
            onChangeText={setFechaDesde}
            placeholder="2026-10-01"
            placeholderTextColor="#94A3B8"
            keyboardType="numbers-and-punctuation"
            maxLength={10}
          />

          <Text style={styles.label}>
            Hasta (AAAA-MM-DD)
          </Text>

          <TextInput
            style={styles.input}
            value={fechaHasta}
            onChangeText={setFechaHasta}
            placeholder="2026-10-31"
            placeholderTextColor="#94A3B8"
            keyboardType="numbers-and-punctuation"
            maxLength={10}
          />

          {(
            !fechaValida(fechaDesde) ||
            !fechaValida(fechaHasta)
          ) && (
            <Text style={styles.advertencia}>
              Escribe las fechas con formato
              AAAA-MM-DD.
            </Text>
          )}

          <Text style={styles.label}>
            Paciente
          </Text>

          <Pressable
            style={styles.selector}
            onPress={() =>
              setMostrarPacientes(true)
            }
          >
            <Text style={styles.selectorTexto}>
              {pacienteFiltro
                ? nombrePaciente(pacienteFiltro)
                : "Todos los pacientes"}
            </Text>

            <Text style={styles.selectorFlecha}>
              ⌄
            </Text>
          </Pressable>

          <Text style={styles.label}>
            Usuario
          </Text>

          <TextInput
            style={styles.input}
            value={usuarioFiltro}
            onChangeText={setUsuarioFiltro}
            placeholder="Buscar por nombre del usuario..."
            placeholderTextColor="#94A3B8"
          />

          <Pressable
            style={styles.limpiarFiltros}
            onPress={() => {
              setBusqueda("");
              setFechaDesde("");
              setFechaHasta("");
              setPacienteFiltro("");
              setUsuarioFiltro("");
            }}
          >
            <Text style={styles.limpiarTexto}>
              Limpiar filtros
            </Text>
          </Pressable>

          {/* LISTADO */}

          {ventasFiltradas.length === 0 ? (
            <View style={styles.sinResultados}>
              <Text style={styles.sinResultadosTexto}>
                No se encontraron ventas.
              </Text>
            </View>
          ) : (
            ventasFiltradas.map((venta) => (
              <View
                key={venta.id}
                style={styles.venta}
              >
                <View style={styles.ventaEncabezado}>
                  <Text style={styles.ventaPaciente}>
                    {nombrePaciente(
                      venta.pacienteId
                    )}
                  </Text>

                  <Text style={styles.ventaTotal}>
                    Bs {dinero(venta.total)}
                  </Text>
                </View>

                <Text style={styles.dato}>
                  Fecha: {
                    fechaVisible(venta.fecha)
                  }
                </Text>

                <Text style={styles.dato}>
                  CI: {
                    ciPaciente(venta.pacienteId)
                  }
                </Text>

                <Text style={styles.dato}>
                  Método: {
                    metodoVisible(venta.metodoPago)
                  }
                </Text>

                <Text style={styles.dato}>
                  Estado: {
                    estadoVisible(venta.estado)
                  }
                </Text>

                <Text style={styles.dato}>
                  Usuario: {
                    nombreUsuarioVenta(venta)
                  }
                </Text>

                <View style={styles.acciones}>
                  <Pressable
                    style={styles.botonDetalle}
                    onPress={() =>
                      setVentaDetalle(venta)
                    }
                  >
                    <Text style={styles.botonDetalleTexto}>
                      Ver detalle
                    </Text>
                  </Pressable>

                  <Pressable
                    style={[
                      styles.botonAzul,
                      generandoPDF === venta.id &&
                        styles.deshabilitado,
                    ]}
                    disabled={generandoPDF !== ""}
                    onPress={() =>
                      generarComprobante(venta)
                    }
                  >
                    {generandoPDF === venta.id ? (
                      <ActivityIndicator
                        color="#FFFFFF"
                      />
                    ) : (
                      <Text style={styles.botonBlanco}>
                        Generar PDF
                      </Text>
                    )}
                  </Pressable>
                </View>
              </View>
            ))
          )}
        </View>
      </ScrollView>

      {/* MODAL DE PACIENTES */}

      <Modal
        visible={mostrarPacientes}
        transparent
        animationType="slide"
        onRequestClose={() =>
          setMostrarPacientes(false)
        }
      >
        <View style={styles.modalFondo}>
          <View style={styles.modalContenido}>
            <Text style={styles.modalTitulo}>
              Filtrar por paciente
            </Text>

            <ScrollView style={{ maxHeight: 350 }}>
              <Pressable
                style={styles.modalOpcion}
                onPress={() => {
                  setPacienteFiltro("");
                  setMostrarPacientes(false);
                }}
              >
                <Text>
                  Todos los pacientes
                </Text>
              </Pressable>

              {pacientes.map((paciente) => (
                <Pressable
                  key={paciente.id}
                  style={styles.modalOpcion}
                  onPress={() => {
                    setPacienteFiltro(
                      paciente.pacienteId
                    );
                    setMostrarPacientes(false);
                  }}
                >
                  <Text style={styles.opcionNombre}>
                    {paciente.nombres}{" "}
                    {paciente.apellidos}
                  </Text>

                  <Text style={styles.dato}>
                    CI: {paciente.ci}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>

            <Pressable
              style={styles.botonCerrar}
              onPress={() =>
                setMostrarPacientes(false)
              }
            >
              <Text style={styles.botonBlanco}>
                Cerrar
              </Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      {/* MODAL DETALLE DE VENTA */}

      <Modal
        visible={ventaDetalle !== null}
        transparent
        animationType="slide"
        onRequestClose={() =>
          setVentaDetalle(null)
        }
      >
        <View style={styles.modalFondo}>
          <View style={styles.modalContenido}>
            <Text style={styles.modalTitulo}>
              Detalle de venta
            </Text>

            {ventaDetalle && (
              <ScrollView style={{ maxHeight: 420 }}>
                <Text style={styles.detalleTexto}>
                  Venta: {ventaDetalle.ventaId}
                </Text>

                <Text style={styles.detalleTexto}>
                  Paciente:{" "}
                  {nombrePaciente(
                    ventaDetalle.pacienteId
                  )}
                </Text>

                <Text style={styles.detalleTexto}>
                  CI:{" "}
                  {ciPaciente(
                    ventaDetalle.pacienteId
                  )}
                </Text>

                <Text style={styles.detalleTexto}>
                  Fecha:{" "}
                  {fechaVisible(
                    ventaDetalle.fecha
                  )}
                </Text>

                <Text style={styles.detalleTexto}>
                  Método:{" "}
                  {metodoVisible(
                    ventaDetalle.metodoPago
                  )}
                </Text>

                <Text style={styles.detalleTexto}>
                  Estado:{" "}
                  {estadoVisible(
                    ventaDetalle.estado
                  )}
                </Text>

                <Text style={styles.detalleTexto}>
                  Usuario:{" "}
                  {nombreUsuarioVenta(
                    ventaDetalle
                  )}
                </Text>

                <Text style={styles.totalFinal}>
                  Total: Bs{" "}
                  {dinero(ventaDetalle.total)}
                </Text>
              </ScrollView>
            )}

            <Pressable
              style={styles.botonCerrar}
              onPress={() =>
                setVentaDetalle(null)
              }
            >
              <Text style={styles.botonBlanco}>
                Cerrar
              </Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </View>
  );
}

// =====================================================
// ESTILOS
// =====================================================

const styles = StyleSheet.create({
  pantalla: {
    flex: 1,
    backgroundColor: C.fondo,
  },

  contenido: {
    padding: 15,
    paddingBottom: 45,
  },

  contenidoGrande: {
    width: "100%",
    maxWidth: 1100,
    alignSelf: "center",
  },

  centrado: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    backgroundColor: C.fondo,
  },

  cargandoTexto: {
    marginTop: 12,
    color: C.secundario,
  },

  errorTitulo: {
    fontSize: 20,
    fontWeight: "800",
    color: C.texto,
    marginBottom: 10,
    textAlign: "center",
  },

  errorTexto: {
    color: C.rojo,
    textAlign: "center",
    marginBottom: 20,
  },

  encabezado: {
    backgroundColor: "#EFF9FF",
    borderWidth: 1,
    borderColor: "#BAE6FD",
    borderRadius: 18,
    padding: 20,
    marginBottom: 16,
  },

  volver: {
    color: "#334155",
    fontWeight: "800",
    marginBottom: 12,
  },

  etiquetaSuperior: {
    color: "#0369A1",
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 1,
    marginBottom: 10,
  },

  titulo: {
    color: C.texto,
    fontSize: 26,
    fontWeight: "900",
  },

  subtitulo: {
    color: C.secundario,
    fontSize: 12,
    lineHeight: 19,
    marginTop: 8,
  },

  estadisticas: {
    flexDirection: "row",
    gap: 8,
    marginBottom: 16,
  },

  estadistica: {
    flex: 1,
    backgroundColor: C.blanco,
    padding: 11,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: C.borde,
  },

  estadisticaEtiqueta: {
    fontSize: 8,
    fontWeight: "800",
    color: "#94A3B8",
  },

  estadisticaNumero: {
    fontSize: 24,
    fontWeight: "900",
    color: C.texto,
    marginTop: 7,
  },

  tarjeta: {
    backgroundColor: C.blanco,
    borderRadius: 17,
    borderWidth: 1,
    borderColor: C.borde,
    padding: 17,
    marginBottom: 17,
  },

  seccionTitulo: {
    fontSize: 19,
    fontWeight: "900",
    color: C.texto,
    marginBottom: 7,
  },

  descripcion: {
    color: C.secundario,
    fontSize: 12,
    lineHeight: 18,
    marginBottom: 16,
  },

  label: {
    fontSize: 12,
    fontWeight: "800",
    color: "#334155",
    marginTop: 12,
    marginBottom: 7,
  },

  input: {
    borderWidth: 1,
    borderColor: "#CBD5E1",
    borderRadius: 10,
    paddingHorizontal: 12,
    minHeight: 46,
    backgroundColor: C.blanco,
    color: C.texto,
  },

  resultados: {
    color: C.secundario,
    marginTop: 10,
    marginBottom: 6,
  },

  advertencia: {
    color: C.rojo,
    fontSize: 12,
    marginTop: 10,
  },

  selector: {
    borderWidth: 1,
    borderColor: "#CBD5E1",
    borderRadius: 10,
    minHeight: 46,
    paddingHorizontal: 12,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },

  selectorTexto: {
    color: "#334155",
    flex: 1,
  },

  selectorFlecha: {
    color: "#334155",
    fontSize: 20,
  },

  limpiarFiltros: {
    alignSelf: "flex-end",
    paddingVertical: 12,
  },

  limpiarTexto: {
    color: C.celeste,
    fontWeight: "800",
  },

  sinResultados: {
    padding: 25,
    alignItems: "center",
  },

  sinResultadosTexto: {
    color: C.secundario,
    textAlign: "center",
    paddingVertical: 12,
  },

  venta: {
    borderWidth: 1,
    borderColor: C.borde,
    borderRadius: 12,
    padding: 15,
    marginTop: 12,
    backgroundColor: "#FAFCFF",
  },

  ventaEncabezado: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 8,
    marginBottom: 8,
  },

  ventaPaciente: {
    flex: 1,
    color: C.texto,
    fontWeight: "800",
    fontSize: 14,
  },

  ventaTotal: {
    color: C.primario,
    fontWeight: "900",
    fontSize: 15,
  },

  dato: {
    color: C.secundario,
    fontSize: 12,
    marginTop: 5,
  },

  acciones: {
    flexDirection: "row",
    gap: 8,
    marginTop: 14,
  },

  botonDetalle: {
    flex: 1,
    backgroundColor: "#E0F2FE",
    padding: 12,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },

  botonDetalleTexto: {
    color: "#0369A1",
    fontWeight: "800",
    textAlign: "center",
  },

  botonAzul: {
    flex: 1,
    backgroundColor: C.primario,
    padding: 12,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },

  botonBlanco: {
    color: C.blanco,
    fontWeight: "800",
    textAlign: "center",
  },

  solicitud: {
    backgroundColor: "#F8FAFC",
    borderWidth: 1,
    borderColor: C.borde,
    borderRadius: 12,
    padding: 14,
    marginTop: 10,
  },

  solicitudActiva: {
    borderColor: C.primario,
    borderWidth: 2,
    backgroundColor: "#EFF6FF",
  },

  seleccionarTexto: {
    color: C.primario,
    fontWeight: "800",
    marginTop: 10,
  },

  detalleSolicitud: {
    borderTopWidth: 1,
    borderTopColor: C.borde,
    marginTop: 18,
    paddingTop: 18,
  },

  analisisFila: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: C.borde,
  },

  analisisNombre: {
    color: "#334155",
    flex: 1,
    marginRight: 10,
  },

  analisisPrecio: {
    color: C.primario,
    fontWeight: "800",
  },

  totalFinal: {
    color: C.primario,
    fontSize: 20,
    fontWeight: "900",
    textAlign: "right",
    marginTop: 15,
    marginBottom: 15,
  },

  metodos: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 8,
  },

  metodo: {
    borderWidth: 1,
    borderColor: "#CBD5E1",
    borderRadius: 9,
    padding: 10,
  },

  metodoActivo: {
    backgroundColor: C.primario,
    borderColor: C.primario,
  },

  metodoTexto: {
    color: "#334155",
    fontSize: 11,
    fontWeight: "800",
  },

  metodoTextoActivo: {
    color: C.blanco,
  },

  botonRegistrar: {
    backgroundColor: C.primario,
    padding: 15,
    borderRadius: 10,
    alignItems: "center",
    marginTop: 20,
  },

  deshabilitado: {
    opacity: 0.5,
  },

  modalFondo: {
    flex: 1,
    backgroundColor: "rgba(15,23,42,0.65)",
    justifyContent: "center",
    padding: 20,
  },

  modalContenido: {
    backgroundColor: C.blanco,
    borderRadius: 17,
    padding: 20,
    maxHeight: "85%",
  },

  modalTitulo: {
    color: C.texto,
    fontSize: 20,
    fontWeight: "900",
    marginBottom: 15,
  },

  modalOpcion: {
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: C.borde,
  },

  opcionNombre: {
    color: C.texto,
    fontWeight: "700",
  },

  detalleTexto: {
    color: "#334155",
    fontSize: 13,
    marginBottom: 10,
  },

  botonCerrar: {
    backgroundColor: "#475569",
    padding: 14,
    borderRadius: 10,
    alignItems: "center",
    marginTop: 15,
  },
});