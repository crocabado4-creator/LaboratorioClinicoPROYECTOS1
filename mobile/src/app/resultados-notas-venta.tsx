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
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from "react-native";

import { useRouter } from "expo-router";

import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  where,
} from "firebase/firestore";

import { onAuthStateChanged } from "firebase/auth";

import {
  getDownloadURL,
  getStorage,
  ref,
} from "firebase/storage";

import * as Print from "expo-print";
import * as Sharing from "expo-sharing";

import { auth, db } from "../firebase/firebase";

import {
  obtenerInformeFinalizado,
  type InformeClinico,
  type ParametroInforme,
} from "../services/informeResultadosService";

// =====================================================
// TIPOS
// =====================================================

type Registro = {
  id: string;
  [campo: string]: any;
};

type Paciente = {
  id: string;
  nombre: string;
  ci: string;
  correo: string;
  telefono: string;
  edad: string;
  fechaNacimiento: unknown;
  sexo: string;
};

type ItemVenta = {
  nombre: string;
  cantidad: number;
  precio: number;
  subtotal: number;
};

type ModalActual =
  | {
      tipo: "resultado";
      registro: Registro;
    }
  | {
      tipo: "venta";
      registro: Registro;
    }
  | null;

// =====================================================
// COLORES
// =====================================================

const C = {
  azul: "#2563EB",
  oscuro: "#19385F",
  blanco: "#FFFFFF",
  fondo: "#F1F5F9",
  gris: "#64748B",
  borde: "#DBEAFE",
  grisClaro: "#E2E8F0",
};

// =====================================================
// UTILIDADES
// =====================================================

function texto(valor: unknown): string {
  if (
    valor === null ||
    valor === undefined ||
    typeof valor === "object"
  ) {
    return "";
  }

  return String(valor).trim();
}

function primero(...valores: unknown[]): string {
  for (const valor of valores) {
    const contenido = texto(valor);

    if (contenido) {
      return contenido;
    }
  }

  return "";
}

function mostrar(valor: unknown): string {
  return texto(valor) || "-";
}

function escaparHTML(valor: unknown): string {
  return texto(valor)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function htmlValor(valor: unknown): string {
  return escaparHTML(mostrar(valor));
}

function normalizar(valor: unknown): string {
  return texto(valor)
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
}

function obtenerError(error: unknown): string {
  return error instanceof Error
    ? error.message
    : "Ocurrió un error inesperado.";
}

function mostrarError(
  titulo: string,
  mensaje: string
): void {
  if (
    Platform.OS === "web" &&
    typeof window !== "undefined"
  ) {
    window.alert(`${titulo}\n\n${mensaje}`);
  } else {
    Alert.alert(titulo, mensaje);
  }
}

function obtenerCampo(
  objeto: any,
  campos: string[],
  defecto = ""
): string {
  if (!objeto) {
    return defecto;
  }

  for (const campo of campos) {
    const valor = texto(objeto[campo]);

    if (valor) {
      return valor;
    }
  }

  return defecto;
}

// =====================================================
// FECHAS
// =====================================================

function crearFechaValida(
  anio: number,
  mes: number,
  dia: number,
  hora = 0,
  minuto = 0,
  segundo = 0
): Date | null {
  if (
    !Number.isInteger(anio) ||
    !Number.isInteger(mes) ||
    !Number.isInteger(dia) ||
    anio < 1900 ||
    anio > 2200 ||
    mes < 1 ||
    mes > 12 ||
    dia < 1 ||
    dia > 31
  ) {
    return null;
  }

  const fecha = new Date(
    anio,
    mes - 1,
    dia,
    hora,
    minuto,
    segundo
  );

  if (
    fecha.getFullYear() !== anio ||
    fecha.getMonth() !== mes - 1 ||
    fecha.getDate() !== dia
  ) {
    return null;
  }

  return fecha;
}

function convertirFecha(valor: unknown): Date | null {
  if (
    valor === null ||
    valor === undefined ||
    valor === ""
  ) {
    return null;
  }

  try {
    if (valor instanceof Date) {
      return Number.isNaN(valor.getTime())
        ? null
        : valor;
    }

    if (typeof valor === "object") {
      const objeto = valor as {
        toDate?: () => Date;
        seconds?: number;
        _seconds?: number;
      };

      if (typeof objeto.toDate === "function") {
        const fecha = objeto.toDate();

        return Number.isNaN(fecha.getTime())
          ? null
          : fecha;
      }

      const segundos =
        objeto.seconds ?? objeto._seconds;

      if (typeof segundos === "number") {
        const fecha = new Date(segundos * 1000);

        return Number.isNaN(fecha.getTime())
          ? null
          : fecha;
      }

      return null;
    }

    if (typeof valor === "number") {
      const fecha = new Date(valor);

      return Number.isNaN(fecha.getTime())
        ? null
        : fecha;
    }

    const cadena = texto(valor);

    // DD/MM/AAAA o DD-MM-AAAA

    const formatoBolivia = cadena.match(
      /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})(?:[,\s]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/
    );

    if (formatoBolivia) {
      return crearFechaValida(
        Number(formatoBolivia[3]),
        Number(formatoBolivia[2]),
        Number(formatoBolivia[1]),
        Number(formatoBolivia[4] || 0),
        Number(formatoBolivia[5] || 0),
        Number(formatoBolivia[6] || 0)
      );
    }

    // AAAA-MM-DD

    const formatoISO = cadena.match(
      /^(\d{4})-(\d{1,2})-(\d{1,2})$/
    );

    if (formatoISO) {
      return crearFechaValida(
        Number(formatoISO[1]),
        Number(formatoISO[2]),
        Number(formatoISO[3])
      );
    }

    const fecha = new Date(cadena);

    return Number.isNaN(fecha.getTime())
      ? null
      : fecha;
  } catch {
    return null;
  }
}

function mostrarFecha(valor: unknown): string {
  if (typeof valor === "string") {
    if (/^\d{1,2}\/\d{1,2}\/\d{4}/.test(valor)) {
      return valor;
    }
  }

  const fecha = convertirFecha(valor);

  return fecha
    ? fecha.toLocaleString("es-BO")
    : mostrar(valor);
}

function mostrarSoloFecha(valor: unknown): string {
  const fecha = convertirFecha(valor);

  if (fecha) {
    return fecha.toLocaleDateString("es-BO");
  }

  const cadena = texto(valor);

  if (/^\d{1,2}\/\d{1,2}\/\d{4}/.test(cadena)) {
    return cadena.split(",")[0];
  }

  return cadena || "-";
}

function fechaVenta(venta: Registro): string {
  return mostrarFecha(
    venta.fechaVenta ??
      venta.fechaRegistro ??
      venta.fechaCreacion ??
      venta.createdAt ??
      venta.fecha
  );
}

function fechaBaseVenta(venta: Registro): Date {
  return (
    convertirFecha(
      venta.fechaVenta ??
        venta.fechaRegistro ??
        venta.fechaCreacion ??
        venta.createdAt ??
        venta.fecha
    ) || new Date()
  );
}

// =====================================================
// CALCULAR EDAD
// =====================================================

function calcularEdad(
  nacimiento: unknown,
  fechaReferencia: Date = new Date()
): number | null {
  const fechaNacimiento = convertirFecha(nacimiento);

  if (!fechaNacimiento) {
    return null;
  }

  if (
    fechaNacimiento.getTime() >
    fechaReferencia.getTime()
  ) {
    return null;
  }

  let edad =
    fechaReferencia.getFullYear() -
    fechaNacimiento.getFullYear();

  const mesReferencia = fechaReferencia.getMonth();
  const mesNacimiento = fechaNacimiento.getMonth();

  const diaReferencia = fechaReferencia.getDate();
  const diaNacimiento = fechaNacimiento.getDate();

  if (
    mesReferencia < mesNacimiento ||
    (
      mesReferencia === mesNacimiento &&
      diaReferencia < diaNacimiento
    )
  ) {
    edad--;
  }

  if (edad < 0 || edad > 130) {
    return null;
  }

  return edad;
}

function obtenerFechaNacimiento(datos: any): unknown {
  return (
    datos?.fechaNacimiento ??
    datos?.fechaDeNacimiento ??
    datos?.fecha_nacimiento ??
    datos?.fechaNac ??
    datos?.nacimiento ??
    datos?.birthDate ??
    datos?.fechaNacimientoPaciente ??
    datos?.datosPersonales?.fechaNacimiento ??
    null
  );
}

function edadPaciente(
  paciente: Paciente,
  fechaReferencia: Date = new Date()
): string {
  // Priorizar la fecha de nacimiento porque
  // permite obtener la edad en la fecha de venta.

  const calculada = calcularEdad(
    paciente.fechaNacimiento,
    fechaReferencia
  );

  if (calculada !== null) {
    return `${calculada} años`;
  }

  // Si no hay fecha de nacimiento, utilizar
  // la edad explícitamente registrada.

  const edadRegistrada = texto(paciente.edad);

  if (edadRegistrada) {
    return /^\d+$/.test(edadRegistrada)
      ? `${edadRegistrada} años`
      : edadRegistrada;
  }

  return "-";
}

// =====================================================
// PACIENTES
// =====================================================

function nombrePaciente(datos: any): string {
  const nombreCompleto = obtenerCampo(
    datos,
    ["nombreCompleto", "nombrePaciente"]
  );

  if (nombreCompleto) {
    return nombreCompleto;
  }

  const nombres = obtenerCampo(
    datos,
    ["nombres", "nombre"]
  );

  const apellidos = obtenerCampo(
    datos,
    ["apellidos", "apellido"]
  );

  return (
    `${nombres} ${apellidos}`.trim() ||
    "Paciente sin nombre"
  );
}

function obtenerPaciente(
  registro: Registro
): Paciente {
  return {
    id: registro.id,

    nombre: nombrePaciente(registro),

    ci: obtenerCampo(
      registro,
      [
        "ci",
        "carnetIdentidad",
        "numeroDocumento",
      ]
    ),

    correo: obtenerCampo(
      registro,
      [
        "correo",
        "email",
        "correoElectronico",
      ]
    ),

    telefono: obtenerCampo(
      registro,
      [
        "telefono",
        "celular",
        "numeroTelefono",
      ]
    ),

    edad: obtenerCampo(
      registro,
      [
        "edad",
        "edadPaciente",
      ]
    ),

    fechaNacimiento:
      obtenerFechaNacimiento(registro),

    sexo: obtenerCampo(
      registro,
      [
        "sexo",
        "genero",
      ]
    ),
  };
}

// =====================================================
// ANÁLISIS
// =====================================================

function nombreAnalisis(datos: any): string {
  return obtenerCampo(
    datos,
    [
      "nombreAnalisis",
      "analisisNombre",
      "nombre",
      "tipoAnalisis",
    ],
    "Análisis clínico"
  );
}

function estadoResultado(datos: any): string {
  if (datos?.validado === true) {
    return "validado";
  }

  return obtenerCampo(
    datos,
    [
      "estado",
      "estadoResultado",
    ],
    "pendiente"
  );
}

// =====================================================
// NÚMEROS Y MONEDA
// =====================================================

function convertirNumero(valor: unknown): number {
  if (typeof valor === "number") {
    return Number.isFinite(valor)
      ? valor
      : 0;
  }

  const cadena = texto(valor).replace(
    /[^\d,.-]/g,
    ""
  );

  if (!cadena) {
    return 0;
  }

  let numeroTexto = cadena;

  if (
    cadena.includes(",") &&
    cadena.includes(".")
  ) {
    numeroTexto =
      cadena.lastIndexOf(",") >
      cadena.lastIndexOf(".")
        ? cadena.replace(/\./g, "").replace(",", ".")
        : cadena.replace(/,/g, "");
  } else {
    numeroTexto = cadena.replace(",", ".");
  }

  const numero = Number(numeroTexto);

  return Number.isFinite(numero)
    ? numero
    : 0;
}

function moneda(valor: unknown): string {
  return (
    "Bs " +
    convertirNumero(valor)
      .toFixed(2)
      .replace(".", ",")
  );
}

// =====================================================
// FIRESTORE
// =====================================================

async function leerDocumento(
  nombreColeccion: string,
  id: string
): Promise<Registro | null> {
  if (!id) {
    return null;
  }

  try {
    const snapshot = await getDoc(
      doc(db, nombreColeccion, id)
    );

    if (!snapshot.exists()) {
      return null;
    }

    return {
      ...snapshot.data(),
      id: snapshot.id,
    };
  } catch (error) {
    console.warn(
      `No se pudo consultar ${nombreColeccion}/${id}`,
      error
    );

    return null;
  }
}

async function consultarColeccion(
  nombre: string,
  laboratorioId: string
): Promise<Registro[]> {
  const snapshot = await getDocs(
    query(
      collection(db, nombre),
      where("laboratorioId", "==", laboratorioId)
    )
  );

  return snapshot.docs.map((documento) => ({
    ...documento.data(),
    id: documento.id,
  }));
}

function pertenecePaciente(
  registro: Registro,
  pacienteId: string
): boolean {
  return [
    registro.pacienteId,
    registro.idPaciente,
    registro.paciente?.id,
  ].some(
    (valor) => texto(valor) === pacienteId
  );
}

function ordenarRegistros(
  registros: Registro[]
): Registro[] {
  return [...registros].sort((a, b) => {
    const fechaA = convertirFecha(
      a.fechaRegistro ??
        a.fechaValidacion ??
        a.fechaVenta ??
        a.createdAt
    );

    const fechaB = convertirFecha(
      b.fechaRegistro ??
        b.fechaValidacion ??
        b.fechaVenta ??
        b.createdAt
    );

    return (
      (fechaB?.getTime() || 0) -
      (fechaA?.getTime() || 0)
    );
  });
}

// =====================================================
// VENTAS
// =====================================================

function obtenerItemsVenta(
  venta: Registro
): ItemVenta[] {
  const opciones = [
    venta.detalles,
    venta.items,
    venta.analisisVendidos,
    venta.detalleVenta,
    venta.analisis,
  ];

  const lista = opciones.find(
    (opcion) =>
      Array.isArray(opcion) &&
      opcion.length > 0
  );

  if (!lista) {
    const precio = convertirNumero(
      venta.total ??
        venta.montoTotal ??
        venta.precio
    );

    return [
      {
        nombre: nombreAnalisis(venta),
        cantidad: 1,
        precio,
        subtotal: precio,
      },
    ];
  }

  return lista.map((item: any) => {
    const cantidad =
      convertirNumero(item?.cantidad ?? 1) || 1;

    const precio = convertirNumero(
      item?.precioUnitario ??
        item?.precio ??
        0
    );

    return {
      nombre:
        typeof item === "string"
          ? item
          : nombreAnalisis(item),

      cantidad,

      precio,

      subtotal: convertirNumero(
        item?.subtotal ??
          cantidad * precio
      ),
    };
  });
}

function obtenerTotalVenta(
  venta: Registro
): number {
  if (
    venta.total !== undefined &&
    venta.total !== null
  ) {
    return convertirNumero(venta.total);
  }

  if (
    venta.montoTotal !== undefined &&
    venta.montoTotal !== null
  ) {
    return convertirNumero(venta.montoTotal);
  }

  return obtenerItemsVenta(venta).reduce(
    (total, item) =>
      total + item.subtotal,
    0
  );
}

// =====================================================
// COMPONENTES
// =====================================================

function Boton({
  titulo,
  onPress,
  secundario = false,
  disabled = false,
}: {
  titulo: string;
  onPress: () => void;
  secundario?: boolean;
  disabled?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={[
        styles.boton,
        secundario && styles.botonSecundario,
        disabled && styles.botonDeshabilitado,
      ]}
    >
      <Text
        style={[
          styles.botonTexto,
          secundario &&
            styles.botonTextoSecundario,
        ]}
      >
        {titulo}
      </Text>
    </Pressable>
  );
}

function Campo({
  etiqueta,
  valor,
}: {
  etiqueta: string;
  valor: unknown;
}) {
  return (
    <View style={styles.campo}>
      <Text style={styles.campoEtiqueta}>
        {etiqueta}
      </Text>

      <Text style={styles.campoValor}>
        {mostrar(valor)}
      </Text>
    </View>
  );
}

function Fila({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <View style={styles.filaCampos}>
      {children}
    </View>
  );
}

// =====================================================
// PARÁMETROS CLÍNICOS
// =====================================================

function parametrosInforme(
  informe: InformeClinico
): ParametroInforme[] {
  if (
    Array.isArray(informe.parametros) &&
    informe.parametros.length > 0
  ) {
    return informe.parametros;
  }

  return [
    {
      id: `general-${informe.id}`,
      nombre: informe.analisisNombre,
      valor: informe.valorResultado,
      unidad: informe.unidad,
      referencia: informe.referencia,
      observacion: informe.observaciones,
    },
  ];
}

function TablaParametros({
  informe,
}: {
  informe: InformeClinico;
}) {
  const parametros = parametrosInforme(informe);

  return (
    <ScrollView horizontal>
      <View style={styles.tablaClinica}>
        <View style={styles.tablaEncabezado}>
          <Text style={styles.colParametro}>
            Parámetro
          </Text>

          <Text style={styles.colResultado}>
            Resultado
          </Text>

          <Text style={styles.colUnidad}>
            Unidad
          </Text>

          <Text style={styles.colReferencia}>
            Referencia
          </Text>

          <Text style={styles.colObservacion}>
            Observación
          </Text>
        </View>

        {parametros.map((parametro, indice) => (
          <View
            key={`${parametro.id}-${indice}`}
            style={styles.tablaFila}
          >
            <Text style={styles.colParametro}>
              {mostrar(parametro.nombre)}
            </Text>

            <Text style={styles.colResultado}>
              {texto(parametro.valor) ||
                "Sin resultado registrado"}
            </Text>

            <Text style={styles.colUnidad}>
              {mostrar(parametro.unidad)}
            </Text>

            <Text style={styles.colReferencia}>
              {mostrar(parametro.referencia)}
            </Text>

            <Text style={styles.colObservacion}>
              {mostrar(parametro.observacion)}
            </Text>
          </View>
        ))}
      </View>
    </ScrollView>
  );
}

// =====================================================
// TABLA VENTA
// =====================================================

function TablaVenta({
  items,
}: {
  items: ItemVenta[];
}) {
  return (
    <ScrollView horizontal>
      <View style={styles.tablaVenta}>
        <View style={styles.tablaEncabezado}>
          <Text style={styles.colVenta}>
            Análisis
          </Text>

          <Text style={styles.colVenta}>
            Cantidad
          </Text>

          <Text style={styles.colVenta}>
            Precio
          </Text>

          <Text style={styles.colVenta}>
            Subtotal
          </Text>
        </View>

        {items.map((item, indice) => (
          <View
            key={indice}
            style={styles.tablaFila}
          >
            <Text style={styles.colVenta}>
              {item.nombre}
            </Text>

            <Text style={styles.colVenta}>
              {item.cantidad}
            </Text>

            <Text style={styles.colVenta}>
              {moneda(item.precio)}
            </Text>

            <Text style={styles.colVenta}>
              {moneda(item.subtotal)}
            </Text>
          </View>
        ))}
      </View>
    </ScrollView>
  );
}

// =====================================================
// LOGO
// =====================================================

async function obtenerLogo(
  logoOriginal: string
): Promise<string> {
  const logo = texto(logoOriginal);

  if (!logo) {
    return "";
  }

  if (
    logo.startsWith("data:image/") ||
    /^https?:\/\//i.test(logo)
  ) {
    return logo;
  }

  try {
    return await getDownloadURL(
      ref(getStorage(), logo)
    );
  } catch (error) {
    console.warn(
      "No se pudo obtener el logo:",
      error
    );

    return "";
  }
}

// =====================================================
// PLANTILLA NOTA DE VENTA
// =====================================================

function construirHTMLVenta(
  venta: Registro,
  paciente: Paciente,
  laboratorio: Registro | null,
  logoURL: string
): string {
  const nombreLaboratorio = primero(
    laboratorio?.nombre,
    laboratorio?.nombreLaboratorio,
    venta.laboratorioNombre,
    "Laboratorio Clínico"
  );

  const direccion = primero(
    laboratorio?.direccion,
    laboratorio?.direccionCompleta,
    laboratorio?.ubicacion?.direccion,
    venta.laboratorioDireccion
  );

  const telefono = primero(
    laboratorio?.telefono,
    laboratorio?.celular,
    laboratorio?.numeroTelefono,
    venta.laboratorioTelefono
  );

  const correo = primero(
    laboratorio?.correo,
    laboratorio?.email,
    laboratorio?.correoElectronico,
    venta.laboratorioCorreo
  );

  const metodoPago = primero(
    venta.metodoPago,
    venta.formaPago,
    venta.tipoPago
  );

  const estado = primero(
    venta.estadoPago,
    venta.estado
  );

  const items = obtenerItemsVenta(venta);

  const total = obtenerTotalVenta(venta);

  const fecha = fechaVenta(venta);

  const fechaDocumento = mostrarSoloFecha(
    venta.fechaVenta ??
      venta.fechaRegistro ??
      venta.fechaCreacion ??
      venta.fecha
  );

  // ===================================================
  // EDAD CALCULADA A LA FECHA DE LA VENTA
  // ===================================================

  const edad = edadPaciente(
    paciente,
    fechaBaseVenta(venta)
  );

  const fechaImpresion =
    new Date().toLocaleString("es-BO");

  const logoHTML = logoURL
    ? `
      <img
        src="${escaparHTML(logoURL)}"
        class="logo"
        alt="Logo del laboratorio"
      />
    `
    : `
      <div class="logo-defecto">+</div>
    `;

  const filas = items
    .map(
      (item) => `
        <tr>
          <td>${htmlValor(item.nombre)}</td>
          <td class="centro">${item.cantidad}</td>
          <td class="derecha">${moneda(item.precio)}</td>
          <td class="derecha">${moneda(item.subtotal)}</td>
        </tr>
      `
    )
    .join("");

  return `
<!DOCTYPE html>
<html lang="es">

<head>

<meta charset="UTF-8">

<meta
  name="viewport"
  content="width=device-width, initial-scale=1.0"
>

<title>Nota de venta</title>

<style>

@page {
  size: A4;
  margin: 0;
}

* {
  box-sizing: border-box;
}

html,
body {
  margin: 0;
  padding: 0;
}

body {
  background: #e5e7eb;
  font-family: Arial, Helvetica, sans-serif;
  font-size: 11px;
  color: #19385f;

  -webkit-print-color-adjust: exact;
  print-color-adjust: exact;
}

/* HERRAMIENTAS */

.herramientas {
  width: 210mm;
  max-width: 100%;
  margin: 20px auto;
  background: #ffffff;
  padding: 14px 18px;
  border-radius: 10px;

  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 15px;
}

.herramientas strong {
  font-size: 14px;
}

.herramientas button {
  background: #2563eb;
  color: white;
  border: none;
  border-radius: 8px;
  padding: 12px 18px;
  cursor: pointer;
  font-size: 12px;
  font-weight: bold;
}

/* PÁGINA */

.pagina {
  width: 210mm;
  min-height: 297mm;
  margin: 0 auto 20px;
  padding: 12mm 15mm 18mm;
  background: #ffffff;

  display: flex;
  flex-direction: column;

  box-shadow:
    0 4px 18px rgba(0,0,0,0.12);
}

.barra-superior {
  width: 100%;
  height: 7px;
  background: #2563eb;
  margin-bottom: 18px;
}

/* LABORATORIO */

.laboratorio {
  background: #f4f7fb;
  border: 1px solid #dce5ef;
  width: 100%;
  border-collapse: separate;
  border-spacing: 0;
}

.laboratorio td {
  padding: 13px 15px;
  vertical-align: middle;
}

.logo-celda {
  width: 125px;
  text-align: center;
}

.logo {
  width: 65px;
  height: 90px;
  object-fit: contain;
}

.logo-defecto {
  width: 65px;
  height: 65px;
  line-height: 65px;
  background: white;
  color: #2563eb;
  font-size: 48px;
  font-weight: bold;
  text-align: center;
  margin: auto;
}

.laboratorio-nombre {
  color: #2563eb;
  font-size: 17px;
  font-weight: bold;
  margin-bottom: 10px;
}

.laboratorio-dato {
  font-size: 10px;
  color: #334155;
  margin: 4px 0;
}

/* TÍTULO */

.titulo {
  margin-top: 12px;
  padding: 13px;
  background: #2563eb;
  color: #ffffff;
  border-radius: 7px;
  text-align: center;
  font-size: 15px;
  font-weight: bold;
}

/* TABLA PACIENTE */

.tabla-paciente {
  width: 100%;
  border-collapse: collapse;
  margin-top: 18px;
}

.tabla-paciente th,
.tabla-paciente td {
  padding: 11px;
  border: 1px solid #dce5ef;
  text-align: left;
  overflow-wrap: anywhere;
}

.tabla-paciente th {
  width: 15%;
  background: #edf2f8;
  color: #26364a;
  font-size: 10px;
  font-weight: bold;
}

.tabla-paciente td {
  width: 35%;
  font-size: 10px;
}

/* SECCIONES */

.seccion-titulo {
  background: #eaf2f8;
  border-left: 10px solid #2563eb;
  color: #2563eb;
  font-size: 12px;
  font-weight: bold;
  margin-top: 23px;
  margin-bottom: 13px;
  padding: 10px 13px;
}

/* INFORMACIÓN DE VENTA */

.tabla-venta-info {
  width: 100%;
  border-collapse: collapse;
}

.tabla-venta-info th,
.tabla-venta-info td {
  padding: 12px;
  border: 1px solid #dce5ef;
  text-align: left;
}

.tabla-venta-info th {
  width: 25%;
  background: #edf2f8;
  font-size: 10px;
}

.tabla-venta-info td {
  width: 75%;
  font-size: 10px;
}

/* DETALLE DE ANÁLISIS */

.tabla-detalle {
  width: 100%;
  border-collapse: collapse;
  table-layout: fixed;
}

.tabla-detalle thead {
  display: table-header-group;
}

.tabla-detalle th {
  background: #2563eb;
  color: white;
  padding: 12px 10px;
  text-align: left;
  font-size: 10px;
  border: 1px solid #dce5ef;
}

.tabla-detalle td {
  padding: 12px 10px;
  background: #f4f7fb;
  border: 1px solid #dce5ef;
  color: #334155;
  font-size: 10px;
  overflow-wrap: anywhere;
}

.tabla-detalle th:nth-child(1) {
  width: 42%;
}

.tabla-detalle th:nth-child(2) {
  width: 19%;
}

.tabla-detalle th:nth-child(3) {
  width: 19%;
}

.tabla-detalle th:nth-child(4) {
  width: 20%;
}

.centro {
  text-align: center;
}

.derecha {
  text-align: right;
}

/* TOTAL */

.total-fila {
  margin-top: 38px;
  display: flex;
  justify-content: flex-end;
}

.total-caja {
  background: #eaf2f8;
  color: #2563eb;
  padding: 24px 26px;
  border-radius: 12px;
  min-width: 275px;
  text-align: right;
  font-size: 18px;
  font-weight: bold;
}

/* PIE */

.pie {
  margin-top: auto;
  border-top: 1px solid #dce5ef;
  padding-top: 13px;
  color: #64748b;
  font-size: 9px;
}

.pie-fila {
  display: flex;
  justify-content: space-between;
  gap: 10px;
}

.pie-centro {
  text-align: center;
  margin-top: 10px;
}

/* IMPRESIÓN */

@media print {
  html,
  body {
    background: white !important;
  }

  .herramientas {
    display: none !important;
  }

  .pagina {
    margin: 0 !important;
    box-shadow: none !important;
  }

  .barra-superior,
  .titulo,
  .seccion-titulo,
  .tabla-detalle th,
  .total-caja {
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }

  tr {
    page-break-inside: avoid;
  }
}

</style>

</head>

<body>

<div class="herramientas">
  <strong>Nota de venta</strong>

  <button onclick="window.print()">
    Guardar PDF / Imprimir
  </button>
</div>

<div class="pagina">

  <div class="barra-superior"></div>

  <table class="laboratorio">
    <tr>
      <td class="logo-celda">
        ${logoHTML}
      </td>

      <td>
        <div class="laboratorio-nombre">
          ${htmlValor(nombreLaboratorio)}
        </div>

        <div class="laboratorio-dato">
          ${htmlValor(direccion)}
        </div>

        <div class="laboratorio-dato">
          Tel.: ${htmlValor(telefono)}
        </div>

        <div class="laboratorio-dato">
          ${htmlValor(correo)}
        </div>
      </td>
    </tr>
  </table>

  <div class="titulo">
    NOTA DE VENTA
  </div>

  <!-- DATOS DEL PACIENTE -->

  <table class="tabla-paciente">

    <tr>
      <th>PACIENTE</th>
      <td>${htmlValor(paciente.nombre)}</td>

      <th>EDAD</th>
      <td>${htmlValor(edad)}</td>
    </tr>

    <tr>
      <th>CI</th>
      <td>${htmlValor(paciente.ci)}</td>

      <th>SEXO</th>
      <td>${htmlValor(paciente.sexo)}</td>
    </tr>

    <tr>
      <th>CORREO</th>
      <td>${htmlValor(paciente.correo)}</td>

      <th>FECHA</th>
      <td>${htmlValor(fechaDocumento)}</td>
    </tr>

  </table>

  <!-- INFORMACIÓN DE VENTA -->

  <div class="seccion-titulo">
    INFORMACIÓN DE LA VENTA
  </div>

  <table class="tabla-venta-info">
    <tr>
      <th>MÉTODO DE PAGO</th>
      <td>${htmlValor(metodoPago)}</td>
    </tr>

    <tr>
      <th>ESTADO</th>
      <td>${htmlValor(estado)}</td>
    </tr>

    <tr>
      <th>FECHA</th>
      <td>${htmlValor(fecha)}</td>
    </tr>
  </table>

  <!-- DETALLE DE ANÁLISIS -->

  <div class="seccion-titulo">
    DETALLE DE ANÁLISIS
  </div>

  <table class="tabla-detalle">

    <thead>
      <tr>
        <th>ANÁLISIS</th>
        <th>CANTIDAD</th>
        <th>PRECIO</th>
        <th>SUBTOTAL</th>
      </tr>
    </thead>

    <tbody>
      ${filas}
    </tbody>

  </table>

  <!-- TOTAL -->

  <div class="total-fila">
    <div class="total-caja">
      TOTAL: ${moneda(total)}
    </div>
  </div>

  <!-- PIE -->

  <footer class="pie">

    <div class="pie-fila">
      <span>
        ${htmlValor(nombreLaboratorio)}
      </span>

      <span>
        Impreso:
        ${escaparHTML(fechaImpresion)}
      </span>
    </div>

    <div class="pie-centro">
      Documento generado con la información
      registrada en el sistema.
    </div>

  </footer>

</div>

</body>
</html>
`;
}

// =====================================================
// PDF CLÍNICO
// =====================================================

function construirHTMLResultado(
  informe: InformeClinico,
  logoURL: string
): string {
  const parametros = parametrosInforme(informe);

  const filas = parametros
    .map((parametro) => {
      const referencia = [
        texto(parametro.referencia),
        texto(parametro.unidad),
      ]
        .filter(Boolean)
        .join(" ");

      return `
        <tr>
          <td>${htmlValor(parametro.nombre)}</td>

          <td class="centro">
            ${htmlValor(
              texto(parametro.valor) ||
                "Sin resultado registrado"
            )}
          </td>

          <td class="centro">
            ${htmlValor(referencia)}
          </td>
        </tr>
      `;
    })
    .join("");

  const logoHTML = logoURL
    ? `
      <img
        src="${escaparHTML(logoURL)}"
        class="logo"
        alt="Logo del laboratorio"
      />
    `
    : `<div class="logo-defecto">+</div>`;

  return `
<!DOCTYPE html>
<html lang="es">

<head>
<meta charset="UTF-8">

<title>Informe de resultados clínicos</title>

<style>

@page {
  size: A4;
  margin: 0;
}

* {
  box-sizing: border-box;
}

body {
  margin: 0;
  background: #e5e7eb;
  color: #19385f;
  font-family: Arial, sans-serif;
  font-size: 11px;

  -webkit-print-color-adjust: exact;
  print-color-adjust: exact;
}

.herramientas {
  padding: 15px;
  text-align: center;
  background: #ffffff;
}

.herramientas button {
  background: #2563eb;
  color: white;
  padding: 12px 20px;
  border: none;
  border-radius: 8px;
  cursor: pointer;
}

.pagina {
  background: #ffffff;
  width: 210mm;
  min-height: 297mm;
  margin: 20px auto;
  padding: 14mm 15mm 18mm;
}

.barra {
  height: 7px;
  background: #2563eb;
  margin-bottom: 17px;
}

.laboratorio {
  background: #f4f7fb;
  padding: 16px;
  width: 100%;
  display: flex;
  align-items: center;
  gap: 25px;
}

.logo {
  width: 75px;
  height: 90px;
  object-fit: contain;
}

.logo-defecto {
  width: 70px;
  height: 70px;
  background: white;
  color: #2563eb;
  text-align: center;
  line-height: 70px;
  font-size: 50px;
}

.laboratorio h2 {
  color: #2563eb;
  margin: 0 0 9px;
}

.laboratorio p {
  margin: 4px 0;
}

.titulo {
  background: #2563eb;
  color: white;
  padding: 13px;
  text-align: center;
  font-size: 16px;
  font-weight: bold;
  margin-top: 12px;
}

.tabla-datos {
  width: 100%;
  border-collapse: collapse;
  margin-top: 20px;
}

.tabla-datos th,
.tabla-datos td {
  border: 1px solid #dce5ef;
  padding: 11px;
  text-align: left;
}

.tabla-datos th {
  background: #edf2f8;
  width: 15%;
}

.tabla-datos td {
  width: 35%;
}

.seccion {
  margin-top: 25px;
  margin-bottom: 15px;
  padding: 10px;
  background: #eaf2f8;
  border-left: 10px solid #2563eb;
  color: #2563eb;
  font-weight: bold;
}

.titulo-resultados {
  color: #2563eb;
  font-size: 15px;
  font-weight: bold;
  margin-top: 28px;
}

.nombre-analisis {
  font-size: 14px;
  font-weight: bold;
  margin-top: 25px;
  margin-bottom: 20px;
}

.tabla-resultados {
  width: 100%;
  border-collapse: collapse;
}

.tabla-resultados th,
.tabla-resultados td {
  padding: 13px;
  border-bottom: 1px solid #dce5ef;
  text-align: left;
}

.centro {
  text-align: center !important;
}

.observaciones {
  margin-top: 30px;
  line-height: 1.8;
}

.validacion {
  margin-top: 45px;
  padding-top: 12px;
  border-top: 1px solid #dce5ef;
  display: flex;
  justify-content: space-between;
}

@media print {
  .herramientas {
    display: none;
  }

  .pagina {
    margin: 0;
  }
}

</style>
</head>

<body>

<div class="herramientas">
  <button onclick="window.print()">
    Guardar PDF / Imprimir
  </button>
</div>

<div class="pagina">

  <div class="barra"></div>

  <div class="laboratorio">

    ${logoHTML}

    <div>
      <h2>
        ${htmlValor(informe.laboratorioNombre)}
      </h2>

      <p>
        ${htmlValor(informe.laboratorioDireccion)}
      </p>

      <p>
        Tel.: ${htmlValor(informe.laboratorioTelefono)}
      </p>

      <p>
        ${htmlValor(informe.laboratorioCorreo)}
      </p>
    </div>

  </div>

  <div class="titulo">
    INFORME DE RESULTADOS CLÍNICOS
  </div>

  <table class="tabla-datos">

    <tr>
      <th>PACIENTE</th>
      <td>${htmlValor(informe.pacienteNombre)}</td>

      <th>EDAD</th>
      <td>${htmlValor(informe.pacienteEdad)}</td>
    </tr>

    <tr>
      <th>CI</th>
      <td>${htmlValor(informe.pacienteCI)}</td>

      <th>SEXO</th>
      <td>${htmlValor(informe.pacienteSexo)}</td>
    </tr>

    <tr>
      <th>CORREO</th>
      <td>${htmlValor(informe.pacienteCorreo)}</td>

      <th>FECHA</th>
      <td>${htmlValor(informe.fechaValidacion)}</td>
    </tr>

  </table>

  <div class="seccion">
    INFORMACIÓN DE LA ORDEN
  </div>

  <table class="tabla-datos">

    <tr>
      <th>REGISTRO</th>
      <td>${htmlValor(informe.fechaRegistro)}</td>

      <th>VALIDACIÓN</th>
      <td>${htmlValor(informe.fechaValidacion)}</td>
    </tr>

    <tr>
      <th>ESTADO</th>
      <td>${htmlValor(informe.estado)}</td>

      <th>ANÁLISIS</th>
      <td>1</td>
    </tr>

  </table>

  <div class="titulo-resultados">
    RESULTADOS DE LABORATORIO
  </div>

  <div class="nombre-analisis">
    ${htmlValor(informe.analisisNombre)}
  </div>

  <table class="tabla-resultados">

    <thead>
      <tr>
        <th>PARÁMETROS</th>
        <th>RESULTADOS</th>
        <th>VALORES DE REFERENCIA</th>
      </tr>
    </thead>

    <tbody>
      ${filas}
    </tbody>

  </table>

  <div class="observaciones">
    <b>Observaciones:</b>

    <p>
      ${htmlValor(informe.observaciones)}
    </p>
  </div>

  <div class="validacion">
    <span>
      Validado por:
      ${htmlValor(informe.validadoPorNombre)}
    </span>

    <span>
      Fecha:
      ${htmlValor(informe.fechaValidacion)}
    </span>
  </div>

</div>

</body>
</html>
`;
}

// =====================================================
// ABRIR PDF EN WEB
// =====================================================

function abrirVentanaPDF(): Window {
  if (typeof window === "undefined") {
    throw new Error(
      "El navegador no está disponible."
    );
  }

  const ventana = window.open("", "_blank");

  if (!ventana) {
    throw new Error(
      "El navegador bloqueó la pestaña del PDF. " +
      "Permite ventanas emergentes en localhost."
    );
  }

  ventana.document.open();

  ventana.document.write(`
    <!DOCTYPE html>
    <html lang="es">
      <head>
        <meta charset="UTF-8">
        <title>Preparando PDF</title>
      </head>

      <body style="
        font-family: Arial;
        padding: 40px;
        color: #19385f;
      ">
        <h2>Preparando documento...</h2>
      </body>
    </html>
  `);

  ventana.document.close();

  return ventana;
}

function mostrarPDFWeb(
  ventana: Window,
  html: string
): void {
  if (ventana.closed) {
    throw new Error(
      "La pestaña del PDF fue cerrada."
    );
  }

  ventana.document.open();
  ventana.document.write(html);
  ventana.document.close();
  ventana.focus();
}

// =====================================================
// GENERAR PDF NATIVO
// =====================================================

async function generarPDFNativo(
  html: string
): Promise<void> {
  const archivo = await Print.printToFileAsync({
    html,
    width: 595,
    height: 842,
  });

  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(archivo.uri, {
      mimeType: "application/pdf",
      dialogTitle: "Guardar PDF",
      UTI: "com.adobe.pdf",
    });
  } else {
    await Print.printAsync({ html });
  }
}

// =====================================================
// PANTALLA PRINCIPAL
// =====================================================

export default function ResultadosNotasVenta() {
  const router = useRouter();

  const { width } = useWindowDimensions();

  const [laboratorioId, setLaboratorioId] =
    useState("");

  const [laboratorio, setLaboratorio] =
    useState<Registro | null>(null);

  const [pacientes, setPacientes] =
    useState<Paciente[]>([]);

  const [
    pacienteSeleccionado,
    setPacienteSeleccionado,
  ] = useState<Paciente | null>(null);

  const [resultados, setResultados] =
    useState<Registro[]>([]);

  const [ventas, setVentas] =
    useState<Registro[]>([]);

  const [busqueda, setBusqueda] =
    useState("");

  const [modal, setModal] =
    useState<ModalActual>(null);

  const [
    informeCompleto,
    setInformeCompleto,
  ] = useState<InformeClinico | null>(null);

  const [cargando, setCargando] =
    useState(true);

  const [cargandoPaciente, setCargandoPaciente] =
    useState(false);

  const [cargandoModal, setCargandoModal] =
    useState(false);

  const [generandoPDF, setGenerandoPDF] =
    useState(false);

  const [error, setError] =
    useState("");

  // ===================================================
  // CARGAR USUARIO, LABORATORIO Y PACIENTES
  // ===================================================

  useEffect(() => {
    let activo = true;

    const cancelar = onAuthStateChanged(
      auth,
      async (usuarioFirebase) => {
        if (!usuarioFirebase) {
          if (activo) {
            setCargando(false);
            setError("Debes iniciar sesión.");
          }

          return;
        }

        try {
          setCargando(true);

          const snapshot = await getDoc(
            doc(
              db,
              "usuarios",
              usuarioFirebase.uid
            )
          );

          if (!snapshot.exists()) {
            throw new Error(
              "No se encontró el usuario."
            );
          }

          const datosUsuario = snapshot.data();

          const id = texto(
            datosUsuario.laboratorioId
          );

          if (!id) {
            throw new Error(
              "No tienes un laboratorio asignado."
            );
          }

          const [
            laboratorioActual,
            listaPacientes,
          ] = await Promise.all([
            leerDocumento("laboratorios", id),
            consultarColeccion("pacientes", id),
          ]);

          if (!activo) {
            return;
          }

          setLaboratorioId(id);
          setLaboratorio(laboratorioActual);

          const lista = listaPacientes.map(
            obtenerPaciente
          );

          lista.sort((a, b) =>
            a.nombre.localeCompare(
              b.nombre,
              "es"
            )
          );

          setPacientes(lista);
          setError("");
        } catch (e: unknown) {
          if (activo) {
            setError(obtenerError(e));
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
  // FILTRAR PACIENTES
  // ===================================================

  const pacientesFiltrados = useMemo(() => {
    const termino = normalizar(busqueda);

    if (!termino) {
      return pacientes;
    }

    return pacientes.filter((paciente) =>
      normalizar(
        `${paciente.nombre} ${paciente.ci}`
      ).includes(termino)
    );
  }, [pacientes, busqueda]);

  // ===================================================
  // SELECCIONAR PACIENTE
  // ===================================================

  const seleccionarPaciente = async (
    paciente: Paciente
  ): Promise<void> => {
    setPacienteSeleccionado(paciente);
    setResultados([]);
    setVentas([]);
    setCargandoPaciente(true);
    setError("");

    try {
      const consultas = await Promise.allSettled([
        consultarColeccion(
          "resultados",
          laboratorioId
        ),

        consultarColeccion(
          "ventas",
          laboratorioId
        ),
      ]);

      const resultadosConsulta = consultas[0];
      const ventasConsulta = consultas[1];

      if (
        resultadosConsulta.status === "fulfilled"
      ) {
        setResultados(
          ordenarRegistros(
            resultadosConsulta.value.filter(
              (registro) =>
                pertenecePaciente(
                  registro,
                  paciente.id
                )
            )
          )
        );
      } else {
        setError(
          obtenerError(
            resultadosConsulta.reason
          )
        );
      }

      if (ventasConsulta.status === "fulfilled") {
        setVentas(
          ordenarRegistros(
            ventasConsulta.value.filter(
              (registro) =>
                pertenecePaciente(
                  registro,
                  paciente.id
                )
            )
          )
        );
      } else {
        console.warn(
          "No se pudieron consultar las ventas:",
          ventasConsulta.reason
        );
      }
    } finally {
      setCargandoPaciente(false);
    }
  };

  // ===================================================
  // VER RESULTADO
  // ===================================================

  const abrirResultado = async (
    resultado: Registro
  ): Promise<void> => {
    setModal({
      tipo: "resultado",
      registro: resultado,
    });

    setInformeCompleto(null);
    setCargandoModal(true);

    try {
      const informe =
        await obtenerInformeFinalizado(
          resultado.id
        );

      if (
        pacienteSeleccionado &&
        informe.pacienteId &&
        informe.pacienteId !==
          pacienteSeleccionado.id
      ) {
        throw new Error(
          "El resultado pertenece a otro paciente."
        );
      }

      setInformeCompleto(informe);
    } catch (e: unknown) {
      mostrarError(
        "Error al consultar resultado",
        obtenerError(e)
      );
    } finally {
      setCargandoModal(false);
    }
  };

  // ===================================================
  // VER NOTA DE VENTA
  // ===================================================

  const abrirVenta = (
    venta: Registro
  ): void => {
    setModal({
      tipo: "venta",
      registro: venta,
    });
  };

  // ===================================================
  // DESCARGAR PDF VENTA
  // ===================================================

  const descargarPDFVenta = async (
    venta: Registro
  ): Promise<void> => {
    if (
      !pacienteSeleccionado ||
      generandoPDF
    ) {
      return;
    }

    let ventana: Window | null = null;

    if (Platform.OS === "web") {
      try {
        ventana = abrirVentanaPDF();
      } catch (e: unknown) {
        mostrarError(
          "Error al abrir PDF",
          obtenerError(e)
        );

        return;
      }
    }

    try {
      setGenerandoPDF(true);

      const laboratorioActual =
        laboratorio ||
        await leerDocumento(
          "laboratorios",
          laboratorioId
        );

      const logoOriginal = primero(
        laboratorioActual?.logoURL,
        laboratorioActual?.logoUrl,
        laboratorioActual?.logo,
        laboratorioActual?.logoLaboratorio,
        venta.laboratorioLogo
      );

      const logoURL = await obtenerLogo(
        logoOriginal
      );

      const html = construirHTMLVenta(
        venta,
        pacienteSeleccionado,
        laboratorioActual,
        logoURL
      );

      if (Platform.OS === "web") {
        if (!ventana) {
          throw new Error(
            "No se pudo abrir el PDF."
          );
        }

        mostrarPDFWeb(ventana, html);

        return;
      }

      await generarPDFNativo(html);
    } catch (e: unknown) {
      mostrarError(
        "Error al generar nota de venta",
        obtenerError(e)
      );

      if (ventana && !ventana.closed) {
        ventana.close();
      }
    } finally {
      setGenerandoPDF(false);
    }
  };

  // ===================================================
  // DESCARGAR PDF CLÍNICO
  // ===================================================

  const descargarPDFResultado = async (): Promise<void> => {
    if (
      !informeCompleto ||
      generandoPDF
    ) {
      return;
    }

    let ventana: Window | null = null;

    if (Platform.OS === "web") {
      try {
        ventana = abrirVentanaPDF();
      } catch (e: unknown) {
        mostrarError(
          "Error al abrir PDF",
          obtenerError(e)
        );

        return;
      }
    }

    try {
      setGenerandoPDF(true);

      const logo = await obtenerLogo(
        informeCompleto.laboratorioLogo
      );

      const html = construirHTMLResultado(
        informeCompleto,
        logo
      );

      if (Platform.OS === "web") {
        if (!ventana) {
          throw new Error(
            "No se pudo abrir el informe."
          );
        }

        mostrarPDFWeb(
          ventana,
          html
        );

        return;
      }

      await generarPDFNativo(html);
    } catch (e: unknown) {
      mostrarError(
        "Error al generar PDF clínico",
        obtenerError(e)
      );

      if (ventana && !ventana.closed) {
        ventana.close();
      }
    } finally {
      setGenerandoPDF(false);
    }
  };

  // ===================================================
  // VOLVER
  // ===================================================

  const volverPacientes = (): void => {
    setPacienteSeleccionado(null);
    setResultados([]);
    setVentas([]);
    setModal(null);
    setInformeCompleto(null);
  };

  // ===================================================
  // CARGANDO
  // ===================================================

  if (cargando) {
    return (
      <View style={styles.centrado}>
        <ActivityIndicator
          size="large"
          color={C.azul}
        />

        <Text style={styles.textoCargando}>
          Cargando pacientes...
        </Text>
      </View>
    );
  }

  // ===================================================
  // INTERFAZ
  // ===================================================

  return (
    <View style={styles.contenedor}>
      <ScrollView
        contentContainerStyle={styles.contenido}
        keyboardShouldPersistTaps="handled"
      >
        {/* DASHBOARD */}

        <Boton
          titulo="← Volver al Dashboard"
          onPress={() => router.replace("/")}
        />

        {/* ENCABEZADO */}

        <View style={styles.encabezado}>
          <Text style={styles.titulo}>
            Resultados de pacientes
          </Text>

          <Text style={styles.subtitulo}>
            Consulta resultados clínicos,
            rangos de referencia y notas de venta.
          </Text>
        </View>

        {/* ERRORES */}

        {Boolean(error) && (
          <View style={styles.errorContenedor}>
            <Text style={styles.errorTexto}>
              {error}
            </Text>
          </View>
        )}

        {/* LISTADO DE PACIENTES */}

        {!pacienteSeleccionado ? (
          <View style={styles.panel}>
            <Text style={styles.panelTitulo}>
              Buscar pacientes
            </Text>

            <TextInput
              style={styles.input}
              placeholder="Buscar por nombre o CI"
              placeholderTextColor="#94A3B8"
              value={busqueda}
              onChangeText={setBusqueda}
            />

            <Text style={styles.textoCantidad}>
              Pacientes encontrados:{" "}
              {pacientesFiltrados.length}
            </Text>

            {pacientesFiltrados.map(
              (paciente) => (
                <View
                  key={paciente.id}
                  style={styles.tarjeta}
                >
                  <Text style={styles.nombre}>
                    {paciente.nombre}
                  </Text>

                  <Text style={styles.dato}>
                    CI: {mostrar(paciente.ci)}
                  </Text>

                  <Boton
                    titulo="Ver resultados y notas"
                    onPress={() =>
                      void seleccionarPaciente(
                        paciente
                      )
                    }
                  />
                </View>
              )
            )}
          </View>
        ) : (
          <>
            <View style={styles.separacion}>
              <Boton
                titulo="← Volver a pacientes"
                secundario
                onPress={volverPacientes}
              />
            </View>

            {/* PACIENTE */}

            <View style={styles.panel}>
              <Text style={styles.nombreGrande}>
                {pacienteSeleccionado.nombre}
              </Text>

              <Text style={styles.dato}>
                CI: {mostrar(pacienteSeleccionado.ci)}
              </Text>

              <Text style={styles.dato}>
                Edad: {edadPaciente(pacienteSeleccionado)}
              </Text>
            </View>

            {cargandoPaciente ? (
              <View style={styles.panel}>
                <ActivityIndicator
                  size="large"
                  color={C.azul}
                />
              </View>
            ) : (
              <>
                {/* RESULTADOS */}

                <View style={styles.panel}>
                  <Text style={styles.panelTitulo}>
                    Resultados clínicos
                  </Text>

                  {resultados.length === 0 ? (
                    <Text style={styles.sinDatos}>
                      No hay resultados registrados.
                    </Text>
                  ) : (
                    resultados.map(
                      (resultado) => (
                        <View
                          key={resultado.id}
                          style={styles.tarjeta}
                        >
                          <Text style={styles.nombre}>
                            {nombreAnalisis(
                              resultado
                            )}
                          </Text>

                          <Text style={styles.dato}>
                            Estado:{" "}
                            {estadoResultado(
                              resultado
                            )}
                          </Text>

                          <Text style={styles.dato}>
                            Fecha:{" "}
                            {mostrarFecha(
                              resultado.fechaValidacion ??
                                resultado.fechaRegistro
                            )}
                          </Text>

                          <Boton
                            titulo="Ver resultado"
                            onPress={() =>
                              void abrirResultado(
                                resultado
                              )
                            }
                          />
                        </View>
                      )
                    )
                  )}
                </View>

                {/* NOTAS DE VENTA */}

                <View style={styles.panel}>
                  <Text style={styles.panelTitulo}>
                    Notas de venta
                  </Text>

                  {ventas.length === 0 ? (
                    <Text style={styles.sinDatos}>
                      No hay notas de venta registradas.
                    </Text>
                  ) : (
                    ventas.map((venta) => (
                      <View
                        key={venta.id}
                        style={styles.tarjeta}
                      >
                        <Text style={styles.nombre}>
                          {obtenerItemsVenta(
                            venta
                          )
                            .map(
                              (item) => item.nombre
                            )
                            .join(", ")}
                        </Text>

                        <Text style={styles.dato}>
                          Fecha: {fechaVenta(venta)}
                        </Text>

                        <Text style={styles.dato}>
                          Total:{" "}
                          {moneda(
                            obtenerTotalVenta(
                              venta
                            )
                          )}
                        </Text>

                        <View style={styles.botonesFila}>
                          <Boton
                            titulo="Ver nota de venta"
                            onPress={() =>
                              abrirVenta(venta)
                            }
                          />

                          <Boton
                            titulo={
                              generandoPDF
                                ? "Generando PDF..."
                                : "Descargar PDF"
                            }
                            secundario
                            disabled={generandoPDF}
                            onPress={() =>
                              void descargarPDFVenta(
                                venta
                              )
                            }
                          />
                        </View>
                      </View>
                    ))
                  )}
                </View>
              </>
            )}
          </>
        )}
      </ScrollView>

      {/* ========================================== */}
      {/* MODAL */}
      {/* ========================================== */}

      <Modal
        visible={modal !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setModal(null)}
      >
        <View style={styles.modalFondo}>
          <View
            style={[
              styles.modalContenido,
              {
                width: Math.min(
                  Math.max(width - 24, 280),
                  1050
                ),
              },
            ]}
          >
            <View style={styles.modalEncabezado}>
              <Text style={styles.modalTitulo}>
                {modal?.tipo === "resultado"
                  ? "Detalle del resultado clínico"
                  : "Detalle de la nota de venta"}
              </Text>

              <Pressable
                style={styles.botonCerrarX}
                onPress={() => setModal(null)}
              >
                <Text style={styles.cerrarTexto}>
                  ×
                </Text>
              </Pressable>
            </View>

            <ScrollView
              style={styles.modalScroll}
              contentContainerStyle={
                styles.modalScrollContenido
              }
            >
              {/* CARGANDO RESULTADO */}

              {modal?.tipo === "resultado" &&
              cargandoModal ? (
                <View style={styles.cargandoModal}>
                  <ActivityIndicator
                    size="large"
                    color={C.azul}
                  />
                </View>
              ) : null}

              {/* RESULTADO CLÍNICO */}

              {modal?.tipo === "resultado" &&
              informeCompleto &&
              !cargandoModal ? (
                <>
                  <Text style={styles.seccionPrincipal}>
                    Información del paciente
                  </Text>

                  <Fila>
                    <Campo
                      etiqueta="Paciente"
                      valor={
                        informeCompleto.pacienteNombre
                      }
                    />

                    <Campo
                      etiqueta="CI"
                      valor={
                        informeCompleto.pacienteCI
                      }
                    />

                    <Campo
                      etiqueta="Correo"
                      valor={
                        informeCompleto.pacienteCorreo
                      }
                    />

                    <Campo
                      etiqueta="Edad"
                      valor={
                        pacienteSeleccionado
                          ? edadPaciente(
                              pacienteSeleccionado,
                              convertirFecha(
                                informeCompleto.fechaValidacion
                              ) || new Date()
                            )
                          : informeCompleto.pacienteEdad
                      }
                    />
                  </Fila>

                  <Text style={styles.seccionPrincipal}>
                    Información del análisis
                  </Text>

                  <Fila>
                    <Campo
                      etiqueta="Análisis"
                      valor={
                        informeCompleto.analisisNombre
                      }
                    />

                    <Campo
                      etiqueta="Número de orden"
                      valor={
                        informeCompleto.numeroOrden ||
                        informeCompleto.ordenId
                      }
                    />

                    <Campo
                      etiqueta="Número de muestra"
                      valor={
                        informeCompleto.numeroMuestra ||
                        informeCompleto.muestraId
                      }
                    />

                    <Campo
                      etiqueta="Tipo de muestra"
                      valor={
                        informeCompleto.tipoMuestra
                      }
                    />
                  </Fila>

                  <Text style={styles.seccionPrincipal}>
                    Parámetros y resultados
                  </Text>

                  <TablaParametros
                    informe={informeCompleto}
                  />

                  <Text style={styles.seccionPrincipal}>
                    Observaciones y validación
                  </Text>

                  <Fila>
                    <Campo
                      etiqueta="Observaciones"
                      valor={
                        informeCompleto.observaciones
                      }
                    />

                    <Campo
                      etiqueta="Estado"
                      valor={
                        informeCompleto.estado
                      }
                    />

                    <Campo
                      etiqueta="Validado por"
                      valor={
                        informeCompleto.validadoPorNombre
                      }
                    />

                    <Campo
                      etiqueta="Fecha de validación"
                      valor={
                        informeCompleto.fechaValidacion
                      }
                    />
                  </Fila>

                  <View style={styles.botonesFila}>
                    <Boton
                      titulo={
                        generandoPDF
                          ? "Generando PDF..."
                          : "Descargar PDF completo"
                      }
                      disabled={generandoPDF}
                      onPress={() =>
                        void descargarPDFResultado()
                      }
                    />

                    <Boton
                      titulo="Cerrar"
                      secundario
                      onPress={() =>
                        setModal(null)
                      }
                    />
                  </View>
                </>
              ) : null}

              {/* NOTA DE VENTA */}

              {modal?.tipo === "venta" ? (
                <>
                  <Text style={styles.seccionPrincipal}>
                    Información del paciente
                  </Text>

                  <Fila>
                    <Campo
                      etiqueta="Paciente"
                      valor={
                        pacienteSeleccionado?.nombre
                      }
                    />

                    <Campo
                      etiqueta="CI"
                      valor={
                        pacienteSeleccionado?.ci
                      }
                    />

                    <Campo
                      etiqueta="Correo"
                      valor={
                        pacienteSeleccionado?.correo
                      }
                    />

                    <Campo
                      etiqueta="Edad"
                      valor={
                        pacienteSeleccionado
                          ? edadPaciente(
                              pacienteSeleccionado,
                              fechaBaseVenta(modal.registro)
                            )
                          : "-"
                      }
                    />
                  </Fila>

                  <Text style={styles.seccionPrincipal}>
                    Información de la venta
                  </Text>

                  <Fila>
                    <Campo
                      etiqueta="Método de pago"
                      valor={obtenerCampo(
                        modal.registro,
                        [
                          "metodoPago",
                          "formaPago",
                          "tipoPago",
                        ]
                      )}
                    />

                    <Campo
                      etiqueta="Estado"
                      valor={obtenerCampo(
                        modal.registro,
                        [
                          "estadoPago",
                          "estado",
                        ]
                      )}
                    />

                    <Campo
                      etiqueta="Fecha"
                      valor={fechaVenta(
                        modal.registro
                      )}
                    />

                    <Campo
                      etiqueta="Total"
                      valor={moneda(
                        obtenerTotalVenta(
                          modal.registro
                        )
                      )}
                    />
                  </Fila>

                  <Text style={styles.seccionPrincipal}>
                    Detalle de análisis
                  </Text>

                  <TablaVenta
                    items={obtenerItemsVenta(
                      modal.registro
                    )}
                  />

                  <View style={styles.botonesFila}>
                    <Boton
                      titulo={
                        generandoPDF
                          ? "Generando PDF..."
                          : "Descargar PDF"
                      }
                      disabled={generandoPDF}
                      onPress={() =>
                        void descargarPDFVenta(
                          modal.registro
                        )
                      }
                    />

                    <Boton
                      titulo="Cerrar"
                      secundario
                      onPress={() =>
                        setModal(null)
                      }
                    />
                  </View>
                </>
              ) : null}
            </ScrollView>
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
  contenedor: {
    flex: 1,
    backgroundColor: C.fondo,
  },

  contenido: {
    width: "100%",
    maxWidth: 1280,
    alignSelf: "center",
    padding: 16,
    paddingBottom: 45,
  },

  centrado: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: C.fondo,
  },

  textoCargando: {
    color: C.oscuro,
    marginTop: 12,
    fontSize: 13,
  },

  encabezado: {
    backgroundColor: "#EFF6FF",
    borderWidth: 1,
    borderColor: "#BFDBFE",
    borderRadius: 16,
    padding: 20,
    marginVertical: 20,
  },

  titulo: {
    fontSize: 23,
    fontWeight: "800",
    color: C.oscuro,
    marginBottom: 8,
  },

  subtitulo: {
    fontSize: 14,
    color: C.gris,
    lineHeight: 21,
  },

  panel: {
    backgroundColor: C.blanco,
    borderWidth: 1,
    borderColor: C.borde,
    borderRadius: 14,
    padding: 18,
    marginBottom: 16,
  },

  panelTitulo: {
    fontSize: 19,
    fontWeight: "800",
    color: C.oscuro,
    marginBottom: 15,
  },

  tarjeta: {
    borderWidth: 1,
    borderColor: C.borde,
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
    backgroundColor: C.blanco,
  },

  nombre: {
    fontSize: 16,
    fontWeight: "800",
    color: C.oscuro,
    marginBottom: 10,
  },

  nombreGrande: {
    fontSize: 20,
    fontWeight: "800",
    color: C.oscuro,
    marginBottom: 10,
  },

  dato: {
    color: "#475569",
    fontSize: 13,
    marginBottom: 8,
  },

  input: {
    borderWidth: 1,
    borderColor: "#CBD5E1",
    backgroundColor: "#F8FAFC",
    borderRadius: 10,
    padding: 13,
    marginBottom: 15,
    color: C.oscuro,
  },

  textoCantidad: {
    color: C.gris,
    fontSize: 12,
    marginBottom: 15,
  },

  sinDatos: {
    color: C.gris,
    fontSize: 13,
    textAlign: "center",
    paddingVertical: 15,
  },

  boton: {
    backgroundColor: C.azul,
    paddingHorizontal: 15,
    paddingVertical: 12,
    borderRadius: 9,
    alignSelf: "flex-start",
    marginTop: 8,
  },

  botonSecundario: {
    backgroundColor: C.grisClaro,
  },

  botonDeshabilitado: {
    opacity: 0.5,
  },

  botonTexto: {
    color: C.blanco,
    fontWeight: "800",
    fontSize: 12,
  },

  botonTextoSecundario: {
    color: C.oscuro,
  },

  botonesFila: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
    marginTop: 20,
  },

  separacion: {
    marginBottom: 15,
  },

  errorContenedor: {
    backgroundColor: "#FEF2F2",
    borderWidth: 1,
    borderColor: "#FECACA",
    borderRadius: 10,
    padding: 14,
    marginBottom: 15,
  },

  errorTexto: {
    color: "#B91C1C",
    fontSize: 13,
  },

  modalFondo: {
    flex: 1,
    backgroundColor: "rgba(15,23,42,0.65)",
    justifyContent: "center",
    alignItems: "center",
    padding: 12,
  },

  modalContenido: {
    backgroundColor: C.blanco,
    borderRadius: 16,
    padding: 20,
    maxHeight: "90%",
    overflow: "hidden",
    elevation: 12,
  },

  modalEncabezado: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 15,
  },

  modalTitulo: {
    fontSize: 20,
    fontWeight: "800",
    color: C.oscuro,
    flex: 1,
    marginRight: 10,
  },

  botonCerrarX: {
    backgroundColor: C.grisClaro,
    width: 34,
    height: 34,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
  },

  cerrarTexto: {
    color: C.oscuro,
    fontSize: 23,
    lineHeight: 27,
  },

  modalScroll: {
    flexGrow: 0,
  },

  modalScrollContenido: {
    paddingBottom: 15,
  },

  cargandoModal: {
    alignItems: "center",
    paddingVertical: 40,
  },

  seccionPrincipal: {
    fontSize: 18,
    fontWeight: "800",
    color: C.oscuro,
    marginTop: 15,
    marginBottom: 16,
  },

  filaCampos: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
    marginBottom: 12,
  },

  campo: {
    backgroundColor: C.fondo,
    padding: 13,
    borderRadius: 9,
    minHeight: 65,
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: "22%",
  },

  campoEtiqueta: {
    fontSize: 11,
    color: C.gris,
    marginBottom: 7,
  },

  campoValor: {
    fontSize: 13,
    fontWeight: "700",
    color: C.oscuro,
  },

  tablaClinica: {
    minWidth: 850,
    borderWidth: 1,
    borderColor: "#D6E4F5",
  },

  tablaVenta: {
    minWidth: 520,
    borderWidth: 1,
    borderColor: "#D6E4F5",
  },

  tablaEncabezado: {
    flexDirection: "row",
    backgroundColor: "#E8F0FC",
  },

  tablaFila: {
    flexDirection: "row",
    borderTopWidth: 1,
    borderTopColor: "#D6E4F5",
    backgroundColor: C.blanco,
  },

  colParametro: {
    width: 220,
    padding: 11,
    color: C.oscuro,
    fontSize: 12,
  },

  colResultado: {
    width: 160,
    padding: 11,
    color: C.oscuro,
    fontSize: 12,
  },

  colUnidad: {
    width: 110,
    padding: 11,
    color: C.oscuro,
    fontSize: 12,
  },

  colReferencia: {
    width: 150,
    padding: 11,
    color: C.oscuro,
    fontSize: 12,
  },

  colObservacion: {
    width: 210,
    padding: 11,
    color: C.oscuro,
    fontSize: 12,
  },

  colVenta: {
    width: 130,
    padding: 10,
    color: C.oscuro,
    fontSize: 12,
  },
});