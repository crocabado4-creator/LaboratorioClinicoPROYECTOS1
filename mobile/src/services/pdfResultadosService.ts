import { Platform } from "react-native";

import * as Print from "expo-print";
import * as Sharing from "expo-sharing";

import {
  getDownloadURL,
  getStorage,
  ref,
} from "firebase/storage";

import type {
  InformeClinico,
  ParametroInforme,
} from "./informeResultadosService";

// ======================================================
// UTILIDADES
// ======================================================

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

function mostrar(valor: unknown): string {
  return texto(valor || "-")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function estadoValido(informe: InformeClinico): boolean {
  const estado = texto(informe.estado)
    .toLowerCase()
    .trim();

  return [
    "validado",
    "finalizado",
    "completado",
    "entregado",
  ].includes(estado);
}

// ======================================================
// LOGO DEL LABORATORIO
// ======================================================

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
    const storage = getStorage();

    return await getDownloadURL(
      ref(storage, logo)
    );
  } catch (error) {
    console.warn(
      "No se pudo obtener el logo:",
      error
    );

    return "";
  }
}

// ======================================================
// OBTENER PARÁMETROS
// ======================================================

function obtenerParametros(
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

// ======================================================
// GENERAR FILAS
// ======================================================

function generarFilas(
  parametros: ParametroInforme[]
): string {
  return parametros
    .map((parametro) => {
      return `
        <tr>
          <td class="nombre-parametro">
            ${mostrar(parametro.nombre)}
          </td>

          <td class="resultado">
            ${mostrar(
              parametro.valor ||
              "Sin resultado registrado"
            )}
          </td>

          <td class="centrado">
            ${mostrar(parametro.unidad)}
          </td>

          <td class="centrado">
            ${mostrar(parametro.referencia)}
          </td>

          <td>
            ${mostrar(parametro.observacion)}
          </td>
        </tr>
      `;
    })
    .join("");
}

// ======================================================
// GENERAR ANÁLISIS
// ======================================================

function generarAnalisis(
  informe: InformeClinico,
  indice: number
): string {
  const parametros = obtenerParametros(informe);

  return `
    <section class="analisis">

      <div class="analisis-encabezado">
        <span class="numero">
          ${String(indice + 1).padStart(2, "0")}
        </span>

        <span class="analisis-nombre">
          ${mostrar(informe.analisisNombre)}
        </span>
      </div>

      <table class="tabla-resultados">

        <thead>
          <tr>
            <th>PARÁMETRO</th>
            <th>RESULTADO</th>
            <th>UNIDAD</th>
            <th>REFERENCIA</th>
            <th>OBSERVACIÓN</th>
          </tr>
        </thead>

        <tbody>
          ${generarFilas(parametros)}
        </tbody>

      </table>

      <div class="validacion">
        <strong>RESULTADO VALIDADO</strong>

        <div>
          Validado por:
          ${mostrar(informe.validadoPorNombre)}
        </div>

        <div class="validacion-fecha">
          Fecha:
          ${mostrar(informe.fechaValidacion)}
        </div>
      </div>

    </section>
  `;
}

// ======================================================
// CONSTRUIR HTML DEL INFORME
// ======================================================

function crearHTML(
  informes: InformeClinico[],
  logo: string,
  mostrarBoton: boolean
): string {
  const principal = informes[0];

  const fechaEmision = new Date().toLocaleString(
    "es-BO"
  );

  const logoHTML = logo
    ? `
      <img
        src="${mostrar(logo)}"
        class="logo"
        alt="Logo del laboratorio"
      />
    `
    : `
      <div class="logo-defecto">+</div>
    `;

  const analisisHTML = informes
    .map((informe, indice) =>
      generarAnalisis(informe, indice)
    )
    .join("");

  const barraHerramientas = mostrarBoton
    ? `
      <div class="herramientas">

        <div class="herramientas-info">
          <strong>Informe clínico</strong>

          <span>
            Documento preparado para imprimir o guardar.
          </span>
        </div>

        <button
          type="button"
          onclick="window.print()"
          class="boton-imprimir"
        >
          Guardar PDF / Imprimir
        </button>

      </div>
    `
    : "";

  return `
<!DOCTYPE html>
<html lang="es">

<head>

<meta charset="UTF-8" />

<meta
  name="viewport"
  content="width=device-width, initial-scale=1.0"
/>

<title>Informe de resultados clínicos</title>

<style>

/* ==================================================
   CONFIGURACIÓN DE IMPRESIÓN
================================================== */

@page {
  size: A4;
  margin: 0;
}

* {
  box-sizing: border-box;
}

html {
  margin: 0;
  padding: 0;
}

body {
  margin: 0;
  padding: 0;

  background: #e5e7eb;
  color: #183153;

  font-family:
    Arial,
    Helvetica,
    sans-serif;

  font-size: 11px;

  -webkit-print-color-adjust: exact;
  print-color-adjust: exact;
}

/* ==================================================
   HERRAMIENTAS WEB
================================================== */

.herramientas {
  width: 210mm;
  max-width: 100%;

  margin: 20px auto;

  padding: 15px 20px;

  background: #ffffff;

  border-radius: 10px;

  display: flex;
  align-items: center;
  justify-content: space-between;

  gap: 15px;

  box-shadow:
    0 3px 12px rgba(0,0,0,0.08);
}

.herramientas-info {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.herramientas-info strong {
  color: #19385f;
  font-size: 14px;
}

.herramientas-info span {
  color: #64748b;
  font-size: 11px;
}

.boton-imprimir {
  background: #2563eb;
  color: #ffffff;

  border: none;
  border-radius: 8px;

  padding: 13px 20px;

  font-size: 13px;
  font-weight: bold;

  cursor: pointer;
}

.boton-imprimir:hover {
  background: #1d4ed8;
}

/* ==================================================
   PÁGINA A4
================================================== */

.pagina {
  width: 210mm;
  min-height: 297mm;

  margin: 20px auto;

  background: #ffffff;

  box-shadow:
    0 5px 20px rgba(0,0,0,0.12);
}

/* ==================================================
   ENCABEZADO
================================================== */

.encabezado {
  background: #2563eb;
  color: #ffffff;

  padding: 35px 55px;
}

.encabezado-tabla {
  width: 100%;
  border-collapse: collapse;
}

.encabezado-tabla td {
  vertical-align: middle;
}

.logo-celda {
  width: 95px;
}

.logo {
  width: 70px;
  height: 70px;

  object-fit: contain;

  background: #ffffff;

  border-radius: 12px;
}

.logo-defecto {
  width: 70px;
  height: 70px;

  line-height: 70px;

  text-align: center;

  background: #ffffff;
  color: #2563eb;

  font-size: 55px;
  font-weight: bold;

  border-radius: 12px;
}

.laboratorio-nombre {
  font-size: 22px;
  font-weight: bold;
}

.laboratorio-subtitulo {
  font-size: 10px;

  margin-top: 8px;

  letter-spacing: 0.5px;
}

.barra-celeste {
  height: 7px;
  background: #0ea5e9;
}

/* ==================================================
   CONTENIDO
================================================== */

.contenido {
  padding: 32px 55px 45px;
}

.titulo-principal {
  font-size: 21px;
  font-weight: bold;

  color: #2563eb;
}

.descripcion {
  color: #64748b;

  font-size: 11px;

  margin-top: 7px;

  padding-bottom: 15px;

  border-bottom:
    1px solid #dce5ef;
}

/* ==================================================
   INFORMACIÓN DEL LABORATORIO
================================================== */

.datos-laboratorio {
  background: #f4f7fb;

  padding: 19px 22px;

  margin-top: 24px;

  border-radius: 12px;

  color: #64748b;

  line-height: 1.9;
}

/* ==================================================
   TÍTULOS DE SECCIÓN
================================================== */

.titulo-seccion {
  margin-top: 26px;
  margin-bottom: 18px;

  padding: 8px 15px;

  color: #2563eb;

  font-size: 15px;
  font-weight: bold;

  border-left:
    10px solid #2563eb;

  page-break-after: avoid;
}

/* ==================================================
   INFORMACIÓN DEL PACIENTE
================================================== */

.tabla-paciente {
  width: 100%;

  border-collapse: separate;
  border-spacing: 0;

  background: #f4f7fb;

  border: 1px solid #dce5ef;

  border-radius: 12px;
}

.tabla-paciente td {
  width: 50%;

  padding: 18px 22px;

  vertical-align: top;
}

.etiqueta {
  color: #64748b;

  font-size: 9px;
  font-weight: bold;

  margin-bottom: 8px;
}

.valor {
  color: #17243d;

  font-size: 12px;
  font-weight: bold;
}

/* ==================================================
   ANÁLISIS
================================================== */

.analisis {
  margin-bottom: 28px;
}

.analisis-encabezado {
  background: #edf2ff;

  border: 1px solid #dce5ef;

  border-radius: 11px;

  padding: 12px 15px;

  color: #2563eb;

  font-size: 14px;
  font-weight: bold;

  margin-bottom: 10px;

  page-break-after: avoid;
}

.numero {
  display: inline-block;

  background: #2563eb;
  color: #ffffff;

  padding: 10px 15px;

  border-radius: 8px;

  margin-right: 15px;
}

.analisis-nombre {
  font-size: 14px;
}

/* ==================================================
   TABLA DE RESULTADOS
================================================== */

.tabla-resultados {
  width: 100%;

  border-collapse: collapse;

  table-layout: fixed;
}

.tabla-resultados thead {
  display: table-header-group;
}

.tabla-resultados th {
  background: #2563eb;
  color: #ffffff;

  padding: 11px 7px;

  border: 1px solid #dce5ef;

  font-size: 9px;
  text-align: left;
}

.tabla-resultados td {
  padding: 11px 7px;

  border: 1px solid #e2e8f0;

  font-size: 10px;

  overflow-wrap: anywhere;
}

.tabla-resultados th:nth-child(1) {
  width: 25%;
}

.tabla-resultados th:nth-child(2) {
  width: 15%;
}

.tabla-resultados th:nth-child(3) {
  width: 12%;
}

.tabla-resultados th:nth-child(4) {
  width: 20%;
}

.tabla-resultados th:nth-child(5) {
  width: 28%;
}

.tabla-resultados tbody tr:nth-child(odd) {
  background: #f4f7fb;
}

.tabla-resultados tr {
  page-break-inside: avoid;
}

.nombre-parametro {
  font-weight: bold;
}

.resultado {
  text-align: center;
  font-weight: bold;
}

.centrado {
  text-align: center;
}

/* ==================================================
   VALIDACIÓN
================================================== */

.validacion {
  background: #dcfce7;

  border-radius: 11px;

  padding: 16px 20px;

  margin-top: 18px;

  line-height: 1.8;

  page-break-inside: avoid;
}

.validacion strong {
  display: block;

  color: #16a34a;

  margin-bottom: 5px;
}

.validacion-fecha {
  color: #64748b;
}

/* ==================================================
   NOTA FINAL
================================================== */

.nota-final {
  color: #64748b;

  font-size: 10px;
  font-style: italic;

  line-height: 1.6;

  margin-top: 35px;
}

/* ==================================================
   PIE DE PÁGINA
================================================== */

.pie {
  margin-top: 75px;

  padding-top: 13px;

  border-top:
    1px solid #dce5ef;

  color: #64748b;

  font-size: 9px;
}

.pie-tabla {
  width: 100%;
  border-collapse: collapse;
}

.pie-tabla td {
  width: 50%;
}

.pie strong {
  display: block;

  color: #2563eb;

  margin-bottom: 7px;
}

.pie-derecha {
  text-align: right;
}

/* ==================================================
   RESPONSIVE
================================================== */

@media screen and (max-width: 850px) {

  .pagina {
    width: 100%;
    min-height: auto;
    margin: 0;
  }

  .herramientas {
    width: 100%;
    margin: 0 0 12px;
    border-radius: 0;
  }

}

/* ==================================================
   IMPRESIÓN
================================================== */

@media print {

  html,
  body {
    margin: 0 !important;
    padding: 0 !important;

    background: #ffffff !important;
  }

  .herramientas {
    display: none !important;
  }

  .pagina {
    width: 210mm;
    min-height: 297mm;

    margin: 0 !important;

    box-shadow: none !important;

    page-break-after: auto;
  }

  .encabezado,
  .barra-celeste,
  .analisis-encabezado,
  .tabla-resultados th,
  .validacion {
    print-color-adjust: exact;
    -webkit-print-color-adjust: exact;
  }

}

</style>

</head>

<body>

${barraHerramientas}

<div class="pagina">

  <!-- ENCABEZADO -->

  <header class="encabezado">

    <table class="encabezado-tabla">
      <tr>

        <td class="logo-celda">
          ${logoHTML}
        </td>

        <td>

          <div class="laboratorio-nombre">
            ${mostrar(principal.laboratorioNombre)}
          </div>

          <div class="laboratorio-subtitulo">
            INFORME DE LABORATORIO CLÍNICO
          </div>

        </td>

      </tr>
    </table>

  </header>

  <div class="barra-celeste"></div>

  <main class="contenido">

    <!-- TÍTULO -->

    <div class="titulo-principal">
      INFORME DE RESULTADOS
    </div>

    <div class="descripcion">
      Resultados clínicos registrados y validados
    </div>

    <!-- LABORATORIO -->

    <div class="datos-laboratorio">

      <div>
        Dirección:
        ${mostrar(principal.laboratorioDireccion)}
      </div>

      <div>
        Teléfono:
        ${mostrar(principal.laboratorioTelefono)}
      </div>

      <div>
        Correo electrónico:
        ${mostrar(principal.laboratorioCorreo)}
      </div>

    </div>

    <!-- PACIENTE -->

    <div class="titulo-seccion">
      INFORMACIÓN DEL PACIENTE
    </div>

    <table class="tabla-paciente">

      <tr>

        <td>
          <div class="etiqueta">
            PACIENTE
          </div>

          <div class="valor">
            ${mostrar(principal.pacienteNombre)}
          </div>
        </td>

        <td>
          <div class="etiqueta">
            DOCUMENTO DE IDENTIDAD
          </div>

          <div class="valor">
            ${mostrar(principal.pacienteCI)}
          </div>
        </td>

      </tr>

      <tr>

        <td>
          <div class="etiqueta">
            FECHA DE VALIDACIÓN
          </div>

          <div class="valor">
            ${mostrar(principal.fechaValidacion)}
          </div>
        </td>

        <td>
          <div class="etiqueta">
            ESTADO DEL INFORME
          </div>

          <div class="valor">
            Validado
          </div>
        </td>

      </tr>

    </table>

    <!-- RESULTADOS -->

    <div class="titulo-seccion">
      RESULTADOS DE LOS ANÁLISIS
    </div>

    ${analisisHTML}

    <!-- NOTA -->

    <div class="nota-final">
      Este documento presenta los resultados clínicos
      registrados y validados en el sistema del laboratorio.
    </div>

    <!-- PIE -->

    <footer class="pie">

      <table class="pie-tabla">
        <tr>

          <td>

            <strong>
              ${mostrar(principal.laboratorioNombre)}
            </strong>

            Documento generado por el sistema
            de gestión clínica.

          </td>

          <td class="pie-derecha">
            Emisión:
            ${mostrar(fechaEmision)}
          </td>

        </tr>
      </table>

    </footer>

  </main>

</div>

</body>

</html>
`;
}

// ======================================================
// ABRIR PESTAÑA PARA PDF WEB
// ======================================================

function abrirVentanaInforme(): Window {
  if (
    typeof window === "undefined" ||
    typeof document === "undefined"
  ) {
    throw new Error(
      "La impresión web necesita un navegador."
    );
  }

  // IMPORTANTE:
  // Se abre ANTES de cualquier await.
  // Esto evita que Chrome bloquee la nueva pestaña.

  const ventana = window.open(
    "",
    "_blank"
  );

  if (!ventana) {
    throw new Error(
      "El navegador bloqueó la pestaña del informe. " +
      "Permite las ventanas emergentes de localhost:8081 " +
      "y vuelve a presionar Generar PDF clínico."
    );
  }

  ventana.document.open();

  ventana.document.write(`
    <!DOCTYPE html>
    <html lang="es">
      <head>
        <meta charset="UTF-8">
        <title>Preparando informe clínico...</title>
      </head>

      <body style="
        font-family: Arial, sans-serif;
        padding: 40px;
        color: #19385f;
      ">
        <h2>Preparando informe de resultados...</h2>

        <p>
          El informe clínico se mostrará en esta pestaña.
        </p>
      </body>
    </html>
  `);

  ventana.document.close();

  return ventana;
}

// ======================================================
// MOSTRAR INFORME EN LA PESTAÑA
// ======================================================

function mostrarInformeWeb(
  ventana: Window,
  html: string
): void {
  if (ventana.closed) {
    throw new Error(
      "La ventana del informe fue cerrada."
    );
  }

  ventana.document.open();

  ventana.document.write(html);

  ventana.document.close();

  ventana.focus();
}

// ======================================================
// GENERAR DOCUMENTO
// ======================================================

async function generarDocumento(
  informes: InformeClinico[]
): Promise<void> {
  if (informes.length === 0) {
    throw new Error(
      "No existen resultados para generar el PDF."
    );
  }

  // ===================================================
  // WEB: ABRIR INMEDIATAMENTE
  // ===================================================

  // Esta operación debe ocurrir antes de cualquier
  // consulta asíncrona para evitar bloqueos del navegador.

  const ventanaWeb =
    Platform.OS === "web"
      ? abrirVentanaInforme()
      : null;

  try {
    const logo = await obtenerLogo(
      informes[0].laboratorioLogo
    );

    const html = crearHTML(
      informes,
      logo,
      Platform.OS === "web"
    );

    // =================================================
    // WEB
    // =================================================

    if (Platform.OS === "web") {
      if (!ventanaWeb) {
        throw new Error(
          "No se pudo abrir la ventana del informe."
        );
      }

      mostrarInformeWeb(
        ventanaWeb,
        html
      );

      return;
    }

    // =================================================
    // ANDROID / IOS
    // =================================================

    const archivo = await Print.printToFileAsync({
      html,
      width: 595,
      height: 842,
    });

    const disponible =
      await Sharing.isAvailableAsync();

    if (disponible) {
      await Sharing.shareAsync(archivo.uri, {
        mimeType: "application/pdf",
        dialogTitle: "Informe de resultados clínicos",
        UTI: "com.adobe.pdf",
      });
    } else {
      await Print.printAsync({
        html,
      });
    }
  } catch (error) {
    if (
      ventanaWeb &&
      !ventanaWeb.closed
    ) {
      ventanaWeb.document.body.innerHTML = `
        <div style="
          font-family: Arial, sans-serif;
          padding: 40px;
          color: #b91c1c;
        ">
          <h2>No se pudo generar el informe</h2>

          <p>
            Se produjo un error al preparar el documento.
          </p>
        </div>
      `;
    }

    throw error;
  }
}

// ======================================================
// PDF INDIVIDUAL
// ======================================================

export async function generarPDFResultado(
  informe: InformeClinico
): Promise<void> {
  if (!estadoValido(informe)) {
    throw new Error(
      "El resultado todavía no está validado."
    );
  }

  await generarDocumento([informe]);
}

// ======================================================
// PDF DE ORDEN COMPLETA
// ======================================================

export async function generarPDFResultadosOrden(
  informes: InformeClinico[]
): Promise<void> {
  if (!informes.length) {
    throw new Error(
      "No existen resultados para esta orden."
    );
  }

  const principal = informes[0];

  const mismaOrden = informes.every(
    (informe) =>
      informe.ordenId === principal.ordenId &&
      informe.pacienteId === principal.pacienteId &&
      informe.laboratorioId === principal.laboratorioId
  );

  if (
    !principal.ordenId ||
    !mismaOrden
  ) {
    throw new Error(
      "Los resultados no pertenecen a la misma orden."
    );
  }

  if (!informes.every(estadoValido)) {
    throw new Error(
      "Existen resultados sin validar."
    );
  }

  await generarDocumento(informes);
}
// =====================================================
// GENERAR PDF DE TODO EL HISTORIAL DE UN PACIENTE
// =====================================================

export async function generarPDFHistorialPaciente(
  informes: InformeClinico[]
): Promise<void> {
  if (informes.length === 0) {
    throw new Error(
      "Este paciente no tiene resultados clínicos disponibles."
    );
  }

  const principal = informes[0];

  // No incluir resultados de otros laboratorios.
  const mismoLaboratorio = informes.every(
    (informe) =>
      informe.laboratorioId === principal.laboratorioId
  );

  if (!mismoLaboratorio) {
    throw new Error(
      "El historial contiene resultados de diferentes laboratorios."
    );
  }

  // Verificar que todos los resultados
  // pertenecen al mismo paciente.
  const mismoPaciente = informes.every((informe) => {
    if (
      principal.pacienteId &&
      informe.pacienteId
    ) {
      return informe.pacienteId === principal.pacienteId;
    }

    return (
      principal.pacienteCI &&
      informe.pacienteCI &&
      informe.pacienteCI === principal.pacienteCI
    );
  });

  if (!mismoPaciente) {
    throw new Error(
      "Los resultados seleccionados pertenecen a diferentes pacientes."
    );
  }

  // Solo incluir resultados clínicos validados.
  if (!informes.every(estadoValido)) {
    throw new Error(
      "El historial contiene resultados que todavía no están validados."
    );
  }

  // Ordenar el historial cronológicamente.
  // No modifica el arreglo original.
  const historialOrdenado = [...informes].sort(
    (a, b) => {
      const fechaA = Date.parse(a.fechaValidacion);
      const fechaB = Date.parse(b.fechaValidacion);

      const valorA = Number.isNaN(fechaA) ? 0 : fechaA;
      const valorB = Number.isNaN(fechaB) ? 0 : fechaB;

      return valorA - valorB;
    }
  );

  // Reutilizar el generador PDF que ya funciona.
  // A diferencia de generarPDFResultadosOrden(),
  // aquí se permiten varias órdenes del mismo paciente.
  await generarDocumento(historialOrdenado);
}