import { Platform } from "react-native";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";

import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  where,
} from "firebase/firestore";

import { auth, db } from "../firebase/firebase";

// =====================================================
// TIPOS
// =====================================================

export type AnalisisPDF = {
  analisisId?: string;
  nombre?: string;
  nombreAnalisis?: string;
  tipo?: string;
  cantidad?: number | string;
  precio?: number | string;
  precioUnitario?: number | string;
  subtotal?: number | string;
};

export type DatosVentaPDF = {
  codigo?: string;
  fecha?: string;

  laboratorioId?: string;
  laboratorio?: string;
  laboratorioLogo?: string;
  laboratorioDireccion?: string;
  laboratorioTelefono?: string;
  laboratorioCorreo?: string;

  paciente?: string;
  pacienteId?: string;
  ci?: string;
  telefono?: string;
  edad?: string;
  sexo?: string;
  correo?: string;

  ordenId?: string;
  solicitudId?: string;

  metodoPago?: string;
  estado?: string;

  analisis?: AnalisisPDF[];
  total?: number | string;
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

type Laboratorio = {
  nombre: string;
  direccion: string;
  telefono: string;
  correo: string;
  logo: string;
};

// =====================================================
// UTILIDADES
// =====================================================

const txt = (valor: unknown): string => {
  if (valor === null || valor === undefined) {
    return "";
  }

  return String(valor).trim();
};

const valor = (...valores: unknown[]): string => {
  return valores.map(txt).find(Boolean) || "";
};

const htmlSeguro = (contenido: unknown): string => {
  return txt(contenido)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
};

const mostrar = (contenido: unknown): string => {
  return htmlSeguro(txt(contenido) || "No registrado");
};

const num = (contenido: unknown): number => {
  const resultado = Number(contenido);

  return Number.isFinite(resultado)
    ? resultado
    : 0;
};

const bs = (contenido: unknown): string => {
  return num(contenido).toLocaleString("es-BO", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
};

// =====================================================
// DATOS INSTITUCIONALES
// =====================================================

async function datosInstitucionales(
  datos: DatosVentaPDF
): Promise<{
  laboratorio: Laboratorio;
  laboratorioId: string;
}> {
  const inicial: Laboratorio = {
    nombre: valor(
      datos.laboratorio,
      "Laboratorio Clínico"
    ),

    direccion: txt(datos.laboratorioDireccion),
    telefono: txt(datos.laboratorioTelefono),
    correo: txt(datos.laboratorioCorreo),
    logo: txt(datos.laboratorioLogo),
  };

  let laboratorioId = txt(datos.laboratorioId);

  try {
    if (!laboratorioId && auth.currentUser) {
      const usuario = await getDoc(
        doc(
          db,
          "usuarios",
          auth.currentUser.uid
        )
      );

      if (usuario.exists()) {
        laboratorioId = txt(
          usuario.data().laboratorioId
        );
      }
    }

    if (!laboratorioId) {
      return {
        laboratorio: inicial,
        laboratorioId,
      };
    }

    const snapshot = await getDoc(
      doc(
        db,
        "laboratorios",
        laboratorioId
      )
    );

    if (!snapshot.exists()) {
      return {
        laboratorio: inicial,
        laboratorioId,
      };
    }

    const laboratorio = snapshot.data();

    return {
      laboratorioId,

      laboratorio: {
        nombre: valor(
          laboratorio.nombreVisible,
          laboratorio.nombre,
          inicial.nombre
        ),

        direccion: valor(
          laboratorio.direccion,
          laboratorio.ciudad,
          inicial.direccion
        ),

        telefono: valor(
          laboratorio.telefono,
          laboratorio.celular,
          inicial.telefono
        ),

        correo: valor(
          laboratorio.email,
          laboratorio.correo,
          laboratorio.correoElectronico,
          inicial.correo
        ),

        logo: valor(
          laboratorio.logoUrl,
          laboratorio.imagenURL,
          laboratorio.logo,
          inicial.logo
        ),
      },
    };
  } catch (error) {
    console.warn(
      "Datos del laboratorio no disponibles:",
      error
    );

    return {
      laboratorio: inicial,
      laboratorioId,
    };
  }
}

// =====================================================
// TELÉFONO DEL PACIENTE
// =====================================================

async function telefonoPaciente(
  datos: DatosVentaPDF,
  laboratorioId: string
): Promise<string> {
  if (txt(datos.telefono)) {
    return txt(datos.telefono);
  }

  if (!laboratorioId) {
    return "";
  }

  try {
    if (datos.pacienteId) {
      const snapshot = await getDoc(
        doc(
          db,
          "pacientes",
          datos.pacienteId
        )
      );

      if (
        snapshot.exists() &&
        txt(snapshot.data().laboratorioId) ===
          laboratorioId
      ) {
        return txt(
          snapshot.data().telefono
        );
      }
    }

    if (!txt(datos.ci)) {
      return "";
    }

    const consulta = query(
      collection(db, "pacientes"),

      where(
        "laboratorioId",
        "==",
        laboratorioId
      ),

      where(
        "ci",
        "==",
        txt(datos.ci)
      )
    );

    const resultado = await getDocs(consulta);

    if (resultado.empty) {
      return "";
    }

    return txt(
      resultado.docs[0].data().telefono
    );
  } catch (error) {
    console.warn(
      "Teléfono de paciente no disponible:",
      error
    );

    return "";
  }
}

// =====================================================
// CONSTRUIR HTML DEL COMPROBANTE
// =====================================================

function crearDocumento(
  titulo: string,
  laboratorio: Laboratorio,
  paciente: string,
  ci: string,
  telefono: string,
  fecha: string,
  filasInfo: Array<[string, string]>,
  analisis: AnalisisPDF[],
  total: number,
  esVenta: boolean
): string {
  // ===================================================
  // LOGO
  // ===================================================

  const logo = laboratorio.logo;

  const logoValido =
    /^(https:\/\/|data:image\/(png|jpeg|webp);base64,)/i.test(
      logo
    );

  const logoSeguro = logoValido
    ? `
      <img
        src="${htmlSeguro(logo)}"
        alt="Logo"
      />
    `
    : "";

  // ===================================================
  // FILAS DE ANÁLISIS
  // ===================================================

  const detalles =
    analisis
      .map((item) => {
        const cant = Math.max(
          1,
          num(item.cantidad ?? 1)
        );

        const precio = num(
          item.precio ?? item.precioUnitario
        );

        const subtotal =
          item.subtotal == null
            ? precio * cant
            : num(item.subtotal);

        return `
          <tr>
            <td>
              ${mostrar(
                valor(
                  item.nombre,
                  item.nombreAnalisis,
                  item.tipo
                )
              )}
            </td>

            <td class="derecha">
              Bs ${bs(precio)}
            </td>

            <td class="centro">
              ${cant}
            </td>

            <td class="derecha">
              Bs ${bs(subtotal)}
            </td>
          </tr>
        `;
      })
      .join("") ||
    `
      <tr>
        <td colspan="4">
          Sin análisis registrados
        </td>
      </tr>
    `;

  // ===================================================
  // INFORMACIÓN DE LA VENTA
  // ===================================================

  const info = filasInfo
    .map(([nombre, contenido]) => {
      return `
        <tr>
          <th>
            ${htmlSeguro(nombre)}
          </th>

          <td>
            ${mostrar(contenido)}
          </td>
        </tr>
      `;
    })
    .join("");

  // ===================================================
  // DOCUMENTO COMPLETO
  // ===================================================

  return `
<!DOCTYPE html>
<html lang="es">

<head>
  <meta charset="utf-8">

  <title>
    ${htmlSeguro(titulo)}
  </title>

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
      padding: 0;
      margin: 0;
    }

    body {
      font-family: Arial, Helvetica, sans-serif;
      color: #334155;
      background: white;
      font-size: 10px;

      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }

    .pagina {
      padding: 14mm 15mm 18mm;
      min-height: 297mm;
      position: relative;
    }

    .barra {
      height: 5mm;
      background: #2563eb;

      position: absolute;
      top: 0;
      left: 0;
      right: 0;
    }

    .cabecera {
      margin-top: 2mm;

      display: flex;
      align-items: center;

      min-height: 36mm;

      padding: 5mm 8mm;

      background: #f5f7fa;

      border: 1px solid #dbe5f1;
      border-radius: 2mm;

      gap: 9mm;
    }

    .logo {
      width: 24mm;
      height: 28mm;

      display: flex;
      align-items: center;
      justify-content: center;

      flex-shrink: 0;
    }

    .logo img {
      max-width: 100%;
      max-height: 100%;
      object-fit: contain;
    }

    .lab {
      color: #2563eb;
      font-weight: bold;

      font-size: 14px;
      margin-bottom: 3mm;
    }

    .contacto {
      font-size: 8px;
      line-height: 1.6;
    }

    .titulo {
      background: #2563eb;
      color: white;

      text-align: center;

      font-size: 12px;
      font-weight: bold;

      padding: 4mm;
      border-radius: 2mm;

      margin: 4mm 0 7mm;
    }

    .tabla {
      border-collapse: collapse;
      width: 100%;

      table-layout: fixed;
    }

    .tabla td,
    .tabla th {
      border: 1px solid #dbe5f1;

      padding: 3mm;

      text-align: left;
      font-size: 9px;
      font-weight: normal;

      overflow-wrap: anywhere;
    }

    .tabla th {
      background: #eef1f7;
      font-weight: bold;
    }

    .seccion {
      margin: 7mm 0 4mm;

      padding: 3mm 4mm;

      background: #eaf2f8;

      border-left: 3mm solid #2563eb;

      color: #2563eb;

      font-size: 10px;
      font-weight: bold;

      page-break-after: avoid;
    }

    .analisis th {
      background: #2563eb;
      color: #ffffff;
      font-weight: bold;
    }

    .analisis tr:nth-child(even) td {
      background: #f4f7fb;
    }

    .analisis td {
      font-size: 9px;
    }

    .derecha {
      text-align: right !important;
    }

    .centro {
      text-align: center !important;
    }

    .total {
      margin: 10mm 0 0 auto;

      padding: 6mm 5mm;

      width: 70mm;

      background: #eaf2f8;

      border-radius: 2mm;

      color: #2563eb;

      text-align: right;

      font-size: 13px;
      font-weight: bold;
    }

    .pie {
      position: absolute;

      bottom: 9mm;

      left: 15mm;
      right: 15mm;

      border-top: 1px solid #dbe5f1;

      padding-top: 3mm;

      display: flex;
      justify-content: space-between;

      font-size: 7px;
      color: #64748b;
    }

    .nota {
      position: absolute;

      bottom: 4mm;

      left: 0;
      right: 0;

      text-align: center;

      font-size: 6px;
      color: #64748b;
    }

    tr,
    .cabecera,
    .titulo,
    .total {
      break-inside: avoid;
    }

    @media print {
      .pagina {
        min-height: 297mm;
      }
    }

  </style>
</head>

<body>

  <main class="pagina">

    <div class="barra"></div>

    <!-- ENCABEZADO INSTITUCIONAL -->

    <header class="cabecera">

      <div class="logo">
        ${logoSeguro}
      </div>

      <div>

        <div class="lab">
          ${mostrar(laboratorio.nombre).toUpperCase()}
        </div>

        <div class="contacto">

          ${mostrar(laboratorio.direccion)}

          <br />

          Tel.: ${mostrar(laboratorio.telefono)}

          <br />

          ${mostrar(laboratorio.correo)}

        </div>

      </div>

    </header>

    <!-- TÍTULO DEL DOCUMENTO -->

    <div class="titulo">
      ${htmlSeguro(titulo)}
    </div>

    <!-- DATOS DEL PACIENTE -->

    <table class="tabla">

      <colgroup>
        <col style="width:14%" />
        <col style="width:38%" />
        <col style="width:13%" />
        <col style="width:35%" />
      </colgroup>

      <tbody>

        <tr>

          <th>PACIENTE</th>

          <td>
            ${mostrar(paciente)}
          </td>

          <th>FECHA</th>

          <td>
            ${mostrar(fecha)}
          </td>

        </tr>

        <tr>

          <th>CI</th>

          <td>
            ${mostrar(ci)}
          </td>

          <th>TELÉFONO</th>

          <td>
            ${mostrar(telefono)}
          </td>

        </tr>

      </tbody>

    </table>

    <!-- INFORMACIÓN DE LA VENTA -->

    <div class="seccion">

      ${
        esVenta
          ? "INFORMACIÓN DE LA VENTA"
          : "INFORMACIÓN DE LA SOLICITUD"
      }

    </div>

    <table class="tabla">

      <colgroup>
        <col style="width:24%" />
        <col style="width:76%" />
      </colgroup>

      <tbody>
        ${info}
      </tbody>

    </table>

    <!-- DETALLE DE ANÁLISIS -->

    <div class="seccion">

      ${
        esVenta
          ? "DETALLE DE ANÁLISIS"
          : "ANÁLISIS SOLICITADOS"
      }

    </div>

    <table class="tabla analisis">

      <colgroup>
        <col style="width:40%" />
        <col style="width:20%" />
        <col style="width:16%" />
        <col style="width:24%" />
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
        ${detalles}
      </tbody>

    </table>

    <!-- TOTAL DE LA VENTA -->

    ${
      esVenta
        ? `
          <div class="total">
            TOTAL: Bs ${bs(total)}
          </div>
        `
        : ""
    }

    <!-- PIE DEL DOCUMENTO -->

    <footer class="pie">

      <span>
        ${mostrar(laboratorio.nombre)}
      </span>

      <span>
        Documento generado por el Sistema de Laboratorio Clínico
      </span>

    </footer>

    <div class="nota">
      Comprobante generado con los datos registrados en el sistema.
    </div>

  </main>

</body>
</html>
`;
}

// =====================================================
// ABRIR VENTANA DE IMPRESIÓN WEB
// =====================================================

function abrirImpresionWeb(): Window {
  if (typeof window === "undefined") {
    throw new Error(
      "La impresión requiere un navegador."
    );
  }

  const ventana = window.open("", "_blank");

  if (!ventana) {
    throw new Error(
      "Permite las ventanas emergentes para generar el comprobante."
    );
  }

  ventana.document.open();

  ventana.document.write(
    "<!doctype html><html lang='es'><head><meta charset='utf-8'></head><body>Preparando comprobante...</body></html>"
  );

  ventana.document.close();

  return ventana;
}

// =====================================================
// TERMINAR DOCUMENTO E IMPRIMIR
// =====================================================

async function terminarDocumento(
  html: string,
  titulo: string,
  ventana: Window | null
): Promise<void> {
  // ===================================================
  // WEB: IMPRIMIR DOCUMENTO INDEPENDIENTE
  // ===================================================

  if (Platform.OS === "web") {
    if (!ventana) {
      throw new Error(
        "No se pudo abrir la impresión."
      );
    }

    ventana.document.open();
    ventana.document.write(html);
    ventana.document.close();

    // Esperar a que cargue el logo.

    const imagenes = Array.from(
      ventana.document.images
    );

    await Promise.race([
      Promise.all(
        imagenes.map((imagen) => {
          if (imagen.complete) {
            return Promise.resolve();
          }

          return new Promise<void>((resolve) => {
            imagen.onload = () => resolve();
            imagen.onerror = () => resolve();
          });
        })
      ),

      new Promise<void>((resolve) => {
        setTimeout(resolve, 2500);
      }),
    ]);

    await new Promise<void>((resolve) => {
      setTimeout(resolve, 250);
    });

    ventana.focus();

    // Imprime solamente el comprobante.
    ventana.print();

    return;
  }

  // ===================================================
  // ANDROID / IOS
  // ===================================================

  const archivo = await Print.printToFileAsync({
    html,
  });

  const disponible = await Sharing.isAvailableAsync();

  if (!disponible) {
    throw new Error(
      "No se puede compartir el PDF en este dispositivo."
    );
  }

  await Sharing.shareAsync(archivo.uri, {
    mimeType: "application/pdf",
    dialogTitle: titulo,
  });
}

// =====================================================
// GENERAR PDF DE VENTA
// =====================================================

export async function generarPDFVenta(
  datos: DatosVentaPDF
): Promise<void> {
  // IMPORTANTE:
  // Abrir la ventana antes de consultar Firebase.
  // Esto evita que el navegador bloquee la impresión.

  const ventana =
    Platform.OS === "web"
      ? abrirImpresionWeb()
      : null;

  try {
    // =================================================
    // DATOS DEL LABORATORIO
    // =================================================

    const {
      laboratorio,
      laboratorioId,
    } = await datosInstitucionales(datos);

    // =================================================
    // DATOS DEL PACIENTE
    // =================================================

    const telefono = await telefonoPaciente(
      datos,
      laboratorioId
    );

    // =================================================
    // ANÁLISIS
    // =================================================

    const analisis = Array.isArray(datos.analisis)
      ? datos.analisis
      : [];

    // =================================================
    // TOTAL
    // =================================================

    const total =
      datos.total == null
        ? analisis.reduce((suma, item) => {
            const cantidad = Math.max(
              1,
              num(item.cantidad ?? 1)
            );

            const precio = num(
              item.precio ?? item.precioUnitario
            );

            const subtotal =
              item.subtotal == null
                ? precio * cantidad
                : num(item.subtotal);

            return suma + subtotal;
          }, 0)
        : num(datos.total);

    // =================================================
    // DOCUMENTO
    // =================================================

    const html = crearDocumento(
      "COMPROBANTE DE VENTA",

      laboratorio,

      txt(datos.paciente),

      txt(datos.ci),

      telefono,

      valor(
        datos.fecha,
        "Sin fecha"
      ),

      [
        [
          "MÉTODO DE PAGO",
          txt(datos.metodoPago).toUpperCase(),
        ],

        [
          "ESTADO",
          valor(
            datos.estado,
            "pagada"
          ).toUpperCase(),
        ],

        [
          "FECHA",
          valor(
            datos.fecha,
            "Sin fecha"
          ),
        ],
      ],

      analisis,

      total,

      true
    );

    await terminarDocumento(
      html,
      "Comprobante de venta",
      ventana
    );
  } catch (error) {
    if (
      ventana &&
      !ventana.closed
    ) {
      ventana.close();
    }

    throw error;
  }
}

// =====================================================
// GENERAR PDF DE SOLICITUD
// =====================================================

export async function generarPDFAnalisis(
  datos: DatosAnalisisPDF
): Promise<void> {
  const ventana =
    Platform.OS === "web"
      ? abrirImpresionWeb()
      : null;

  try {
    const laboratorio: Laboratorio = {
      nombre: valor(
        datos.laboratorio,
        "Laboratorio Clínico"
      ),

      direccion: txt(
        datos.laboratorioDireccion
      ),

      telefono: txt(
        datos.laboratorioTelefono
      ),

      correo: txt(
        datos.laboratorioCorreo
      ),

      logo: txt(
        datos.laboratorioLogo
      ),
    };

    const html = crearDocumento(
      "SOLICITUD DE ANÁLISIS",

      laboratorio,

      txt(datos.paciente),

      txt(datos.ci),

      "",

      valor(
        datos.fecha,
        "Sin fecha"
      ),

      [
        [
          "CÓDIGO",
          txt(datos.codigo),
        ],

        [
          "ESTADO",
          txt(datos.estado),
        ],

        [
          "FECHA",
          valor(
            datos.fecha,
            "Sin fecha"
          ),
        ],
      ],

      datos.analisis || [],

      0,

      false
    );

    await terminarDocumento(
      html,
      "Solicitud de análisis",
      ventana
    );
  } catch (error) {
    if (
      ventana &&
      !ventana.closed
    ) {
      ventana.close();
    }

    throw error;
  }
}