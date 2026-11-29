import { Platform } from "react-native";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";

// ======================================================
// TIPOS
// ======================================================

export type AnalisisPDF = {
  nombre?: string;
  tipo?: string;
  cantidad?: number | string;
  precio?: number | string;
};

export type DatosVentaPDF = {
  codigo?: string;
  fecha?: string;

  laboratorio?: string;
  laboratorioLogo?: string;
  laboratorioDireccion?: string;
  laboratorioTelefono?: string;
  laboratorioCorreo?: string;

  paciente?: string;
  ci?: string;
  telefono?: string;
  edad?: string;
  sexo?: string;
  correo?: string;

  usuarioNombre?: string;

  metodoPago?: string;
  estado?: string;

  analisis?: AnalisisPDF[];
  total?: number | string;

  // Se conservan para compatibilidad con otros módulos.
  ordenId?: string;
  solicitudId?: string;
};

export type DatosAnalisisPDF = {
  codigo?: string;
  fecha?: string;

  laboratorio?: string;
  laboratorioLogo?: string;
  laboratorioDireccion?: string;
  laboratorioTelefono?: string;
  laboratorioCorreo?: string;

  paciente?: string;
  ci?: string;
  estado?: string;

  analisis?: AnalisisPDF[];
};

// ======================================================
// UTILIDADES
// ======================================================

function texto(valor: unknown): string {
  return String(valor ?? "").trim();
}

function escapar(valor: unknown): string {
  return texto(valor)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function mostrar(valor: unknown): string {
  return escapar(texto(valor) || "-");
}

function numero(valor: unknown): number {
  const n = Number(valor ?? 0);

  return Number.isFinite(n) ? n : 0;
}

function dinero(valor: unknown): string {
  return numero(valor)
    .toFixed(2)
    .replace(".", ",");
}

function cantidad(valor: unknown): number {
  const n = numero(valor ?? 1);

  return n > 0 ? n : 1;
}

function metodoVisible(valor: unknown): string {
  const metodo = texto(valor).toLowerCase();

  switch (metodo) {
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

function estadoVisible(valor: unknown): string {
  const estado = texto(valor).toLowerCase();

  if (
    estado === "pagada" ||
    estado === "pagado"
  ) {
    return "PAGADA";
  }

  return texto(valor).toUpperCase() || "PAGADA";
}

// ======================================================
// ENCABEZADO DEL LABORATORIO
// ======================================================

function encabezado(
  nombre: string,
  logo?: string,
  direccion?: string,
  telefono?: string,
  correo?: string
): string {
  const logoValido =
    /^(https:\/\/|data:image\/(png|jpeg|jpg|webp);base64,)/i.test(
      texto(logo)
    );

  return `
    <div class="laboratorio">

      ${
        logoValido
          ? `
            <div class="laboratorio-logo">
              <img src="${escapar(logo)}" alt="Logo" />
            </div>
          `
          : `
            <div class="laboratorio-logo laboratorio-logo-default">
              🧪
            </div>
          `
      }

      <div class="laboratorio-datos">
        <div class="laboratorio-nombre">
          ${mostrar(nombre)}
        </div>

        <div class="laboratorio-detalle">
          ${mostrar(direccion)}
        </div>

        <div class="laboratorio-detalle">
          Tel.: ${mostrar(telefono)}
        </div>

        <div class="laboratorio-detalle">
          ${mostrar(correo)}
        </div>
      </div>

    </div>
  `;
}

// ======================================================
// ESTILOS PARA PDF
// ======================================================

const estilos = `
@page {
  size: A4;
  margin: 12mm 13mm 14mm 13mm;
}

* {
  box-sizing: border-box;
}

html, body {
  margin: 0;
  padding: 0;
  font-family: Arial, Helvetica, sans-serif;
  color: #253449;
  background: #ffffff;
  font-size: 11px;
  -webkit-print-color-adjust: exact;
  print-color-adjust: exact;
}

.barra-superior {
  height: 17px;
  background: #2563eb;
  margin-bottom: 22px;
}

.contenedor {
  padding: 0 3px;
}

.laboratorio {
  display: flex;
  align-items: flex-start;
  gap: 20px;
  background: #f5f8fc;
  border: 1px solid #dbe5f0;
  border-radius: 10px;
  padding: 16px 20px;
  min-height: 120px;
  margin-bottom: 16px;
}

.laboratorio-logo {
  width: 85px;
  height: 105px;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  flex-shrink: 0;
}

.laboratorio-logo img {
  max-width: 100%;
  max-height: 100%;
  object-fit: contain;
}

.laboratorio-logo-default {
  background: #dbeafe;
  color: #2563eb;
  font-size: 34px;
  border-radius: 8px;
}

.laboratorio-datos {
  flex: 1;
}

.laboratorio-nombre {
  color: #2563eb;
  font-size: 17px;
  font-weight: 800;
  margin-bottom: 10px;
}

.laboratorio-detalle {
  color: #334155;
  font-size: 10px;
  line-height: 1.5;
}

.titulo-principal {
  background: #2563eb;
  color: white;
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
  margin-bottom: 30px;
}

.tabla-datos td {
  border: 1px solid #dbe5f0;
  padding: 11px 13px;
  font-size: 10px;
}

.tabla-datos .etiqueta {
  font-weight: 800;
  background: #f0f3f8;
  color: #334155;
}

.tabla-datos .valor {
  background: #ffffff;
  color: #334155;
}

.titulo-seccion {
  border-left: 11px solid #2563eb;
  background: #eaf2f8;
  color: #2563eb;
  padding: 12px 16px;
  font-weight: 800;
  font-size: 12px;
  border-radius: 0 8px 8px 0;
  margin: 34px 0 15px;
}

.tabla-analisis {
  border-collapse: collapse;
  width: 100%;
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
  text-align: center !important;
}

.derecha {
  text-align: right !important;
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
  text-align: right;
  font-size: 17px;
  font-weight: 800;
  padding: 21px;
  border-radius: 10px;
}

.pie {
  margin-top: 110px;
  border-top: 1px solid #dbe5f0;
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
  .laboratorio,
  .titulo-principal,
  .titulo-seccion,
  .tabla-analisis th,
  .tabla-datos .etiqueta,
  .total {
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
}
`;

// ======================================================
// GENERAR DOCUMENTO
// ======================================================

async function generarDocumento(
  html: string,
  nombre: string
): Promise<void> {
  if (Platform.OS === "web") {
    if (typeof window === "undefined") {
      throw new Error(
        "No se puede imprimir fuera del navegador."
      );
    }

    const ventana = window.open(
      "",
      "_blank",
      "width=1000,height=850"
    );

    if (!ventana) {
      throw new Error(
        "El navegador bloqueó la ventana del PDF. Permite las ventanas emergentes."
      );
    }

    ventana.document.open();
    ventana.document.write(html);
    ventana.document.close();

    ventana.onload = () => {
      ventana.focus();
      ventana.print();
    };

    return;
  }

  const archivo = await Print.printToFileAsync({
    html,
    base64: false,
  });

  const disponible =
    await Sharing.isAvailableAsync();

  if (disponible) {
    await Sharing.shareAsync(archivo.uri, {
      mimeType: "application/pdf",
      dialogTitle: nombre,
      UTI: "com.adobe.pdf",
    });
  } else {
    await Print.printAsync({ html });
  }
}

// ======================================================
// COMPROBANTE DE VENTA
// ======================================================

export async function generarPDFVenta(
  datos: DatosVentaPDF
): Promise<void> {
  const analisis = Array.isArray(datos.analisis)
    ? datos.analisis
    : [];

  const filas = analisis
    .map((item) => {
      const cant = cantidad(item.cantidad);

      const precio = numero(item.precio);

      const subtotal = cant * precio;

      return `
        <tr>
          <td>
            ${mostrar(item.nombre || item.tipo)}
          </td>

          <td class="derecha">
            Bs ${dinero(precio)}
          </td>

          <td class="centro">
            ${cant}
          </td>

          <td class="derecha">
            Bs ${dinero(subtotal)}
          </td>
        </tr>
      `;
    })
    .join("");

  const totalCalculado = analisis.reduce(
    (acumulado, item) => {
      return (
        acumulado +
        cantidad(item.cantidad) *
          numero(item.precio)
      );
    },
    0
  );

  const total =
    datos.total !== undefined &&
    datos.total !== null &&
    texto(datos.total) !== ""
      ? numero(datos.total)
      : totalCalculado;

  const html = `
<!DOCTYPE html>
<html lang="es">

<head>
<meta charset="UTF-8">
<meta
  name="viewport"
  content="width=device-width, initial-scale=1.0"
/>

<title>Comprobante de venta</title>

<style>
${estilos}
</style>
</head>

<body>

<div class="barra-superior"></div>

<div class="contenedor">

  ${encabezado(
    datos.laboratorio || "Laboratorio Clínico",
    datos.laboratorioLogo,
    datos.laboratorioDireccion,
    datos.laboratorioTelefono,
    datos.laboratorioCorreo
  )}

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
        ${mostrar(datos.paciente)}
      </td>

      <td class="etiqueta">FECHA</td>
      <td class="valor">
        ${mostrar(datos.fecha)}
      </td>
    </tr>

    <tr>
      <td class="etiqueta">CI</td>
      <td class="valor">
        ${mostrar(datos.ci)}
      </td>

      <td class="etiqueta">TELÉFONO</td>
      <td class="valor">
        ${mostrar(datos.telefono)}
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
      <td class="etiqueta">
        MÉTODO DE PAGO
      </td>

      <td class="valor">
        ${mostrar(metodoVisible(datos.metodoPago))}
      </td>
    </tr>

    <tr>
      <td class="etiqueta">
        ESTADO
      </td>

      <td class="valor">
        ${mostrar(estadoVisible(datos.estado))}
      </td>
    </tr>

    <tr>
      <td class="etiqueta">
        FECHA
      </td>

      <td class="valor">
        ${mostrar(datos.fecha)}
      </td>
    </tr>

    <tr>
      <td class="etiqueta">
        USUARIO
      </td>

      <td class="valor">
        ${mostrar(datos.usuarioNombre)}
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

  <div class="total-contenedor">
    <div class="total">
      TOTAL: Bs ${dinero(total)}
    </div>
  </div>

  <div class="pie">
    <span>
      ${mostrar(
        datos.laboratorio || "Laboratorio Clínico"
      )}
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

  await generarDocumento(
    html,
    "Comprobante de venta"
  );
}

// ======================================================
// DOCUMENTO DE ANÁLISIS
// ======================================================

export async function generarPDFAnalisis(
  datos: DatosAnalisisPDF
): Promise<void> {
  const lista = Array.isArray(datos.analisis)
    ? datos.analisis
    : [];

  const filas = lista
    .map((item) => `
      <tr>
        <td>
          ${mostrar(item.nombre || item.tipo)}
        </td>

        <td class="centro">
          ${cantidad(item.cantidad)}
        </td>

        <td class="derecha">
          Bs ${dinero(item.precio)}
        </td>
      </tr>
    `)
    .join("");

  const html = `
<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8">
<title>Solicitud de análisis</title>
<style>
${estilos}
</style>
</head>

<body>

<div class="barra-superior"></div>

<div class="contenedor">

  ${encabezado(
    datos.laboratorio || "Laboratorio Clínico",
    datos.laboratorioLogo,
    datos.laboratorioDireccion,
    datos.laboratorioTelefono,
    datos.laboratorioCorreo
  )}

  <div class="titulo-principal">
    SOLICITUD DE ANÁLISIS
  </div>

  <table class="tabla-datos">

    <tr>
      <td class="etiqueta">PACIENTE</td>
      <td class="valor">
        ${mostrar(datos.paciente)}
      </td>
    </tr>

    <tr>
      <td class="etiqueta">CI</td>
      <td class="valor">
        ${mostrar(datos.ci)}
      </td>
    </tr>

    <tr>
      <td class="etiqueta">FECHA</td>
      <td class="valor">
        ${mostrar(datos.fecha)}
      </td>
    </tr>

    <tr>
      <td class="etiqueta">ESTADO</td>
      <td class="valor">
        ${mostrar(datos.estado)}
      </td>
    </tr>

  </table>

  <div class="titulo-seccion">
    ANÁLISIS SOLICITADOS
  </div>

  <table class="tabla-analisis">

    <thead>
      <tr>
        <th>ANÁLISIS</th>
        <th>CANTIDAD</th>
        <th>PRECIO</th>
      </tr>
    </thead>

    <tbody>
      ${
        filas ||
        `
          <tr>
            <td colspan="3" class="centro">
              Sin análisis registrados
            </td>
          </tr>
        `
      }
    </tbody>

  </table>

  <div class="pie">
    <span>
      ${mostrar(
        datos.laboratorio || "Laboratorio Clínico"
      )}
    </span>
    <span>
      Documento clínico
    </span>
  </div>

  <div class="pie-final">
    Documento generado por el Sistema de Laboratorio Clínico
  </div>

</div>

</body>
</html>
`;

  await generarDocumento(
    html,
    "Solicitud de análisis"
  );
}