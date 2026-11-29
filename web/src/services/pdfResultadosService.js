import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";

// =====================================================
// COLORES
// =====================================================

const COLOR = {
  azul: [37, 99, 235],
  azulOscuro: [25, 56, 95],
  celeste: [14, 165, 233],
  fondo: [244, 247, 251],
  fondoAzul: [235, 241, 255],
  borde: [218, 228, 240],
  texto: [25, 56, 95],
  gris: [100, 116, 139],
  blanco: [255, 255, 255],
  verde: [22, 163, 74],
  verdeFondo: [220, 252, 231],
};

// =====================================================
// UTILIDADES
// =====================================================

function texto(valor, defecto = "-") {
  if (
    valor === null ||
    valor === undefined ||
    typeof valor === "object"
  ) {
    return defecto;
  }

  const resultado = String(valor).trim();

  return resultado || defecto;
}

function primero(...valores) {
  for (const valor of valores) {
    const resultado = texto(valor, "");

    if (resultado) {
      return resultado;
    }
  }

  return "";
}

function nombrePaciente(paciente) {
  if (!paciente) {
    return "Paciente no identificado";
  }

  const completo = primero(
    paciente.nombreCompleto,
    paciente.nombrePaciente
  );

  if (completo) {
    return completo;
  }

  const nombres = primero(
    paciente.nombres,
    paciente.nombre
  );

  const apellidos = primero(
    paciente.apellidos,
    paciente.apellido
  );

  return (
    `${nombres} ${apellidos}`.trim() ||
    "Paciente no identificado"
  );
}

function fechaVisible(valor) {
  if (!valor) {
    return "-";
  }

  try {
    let fecha;

    if (typeof valor.toDate === "function") {
      fecha = valor.toDate();
    } else if (
      typeof valor.seconds === "number"
    ) {
      fecha = new Date(valor.seconds * 1000);
    } else {
      fecha = new Date(valor);
    }

    if (Number.isNaN(fecha.getTime())) {
      return "-";
    }

    return fecha.toLocaleString("es-BO");
  } catch {
    return "-";
  }
}

function rangoReferencia(valor) {
  if (
    valor === null ||
    valor === undefined ||
    valor === ""
  ) {
    return "-";
  }

  if (
    typeof valor === "string" ||
    typeof valor === "number"
  ) {
    return String(valor);
  }

  if (typeof valor === "object") {
    const descripcion = primero(
      valor.textoReferencia,
      valor.texto,
      valor.descripcion,
      valor.referencia
    );

    if (descripcion) {
      return descripcion;
    }

    const minimo =
      valor.minimo ??
      valor.min ??
      valor.valorMinimo;

    const maximo =
      valor.maximo ??
      valor.max ??
      valor.valorMaximo;

    if (
      minimo !== undefined &&
      maximo !== undefined
    ) {
      return `${minimo} - ${maximo}`;
    }
  }

  return "-";
}

function color(pdf, valor) {
  pdf.setTextColor(...valor);
}

function relleno(pdf, valor) {
  pdf.setFillColor(...valor);
}

function borde(pdf, valor) {
  pdf.setDrawColor(...valor);
}

function agregarTexto(
  pdf,
  valor,
  x,
  y,
  {
    size = 9,
    bold = false,
    colorTexto = COLOR.texto,
    maxWidth,
  } = {}
) {
  pdf.setFont(
    "helvetica",
    bold ? "bold" : "normal"
  );

  pdf.setFontSize(size);
  color(pdf, colorTexto);

  const contenido = String(valor ?? "");

  if (maxWidth) {
    const lineas = pdf.splitTextToSize(
      contenido,
      maxWidth
    );

    pdf.text(lineas, x, y);

    return lineas.length * size * 0.36;
  }

  pdf.text(contenido, x, y);

  return size * 0.36;
}

// =====================================================
// LOGO
// =====================================================

async function cargarLogo(url) {
  if (!url || typeof window === "undefined") {
    return null;
  }

  try {
    const respuesta = await fetch(url);

    if (!respuesta.ok) {
      return null;
    }

    const archivo = await respuesta.blob();

    if (!archivo.type.startsWith("image/")) {
      return null;
    }

    return await new Promise((resolve) => {
      const lector = new FileReader();

      lector.onload = () => {
        resolve(lector.result);
      };

      lector.onerror = () => resolve(null);

      lector.readAsDataURL(archivo);
    });
  } catch {
    return null;
  }
}

// =====================================================
// ENCABEZADO
// =====================================================

function dibujarEncabezado(
  pdf,
  laboratorio,
  logo
) {
  const ancho = pdf.internal.pageSize.getWidth();

  const nombre = primero(
    laboratorio?.nombreVisible,
    laboratorio?.nombre,
    "Laboratorio Clínico"
  );

  relleno(pdf, COLOR.azul);

  pdf.rect(
    0,
    0,
    ancho,
    39,
    "F"
  );

  relleno(pdf, COLOR.celeste);

  pdf.rect(
    0,
    39,
    ancho,
    1.7,
    "F"
  );

  // Espacio del logo

  relleno(pdf, COLOR.blanco);

  pdf.roundedRect(
    15,
    10,
    19,
    19,
    3,
    3,
    "F"
  );

  if (logo) {
    try {
      pdf.addImage(
        logo,
        "PNG",
        17,
        12,
        15,
        15
      );
    } catch {
      agregarTexto(
        pdf,
        "LC",
        20,
        22,
        {
          size: 10,
          bold: true,
          colorTexto: COLOR.azul,
        }
      );
    }
  } else {
    agregarTexto(
      pdf,
      "LC",
      20,
      22,
      {
        size: 10,
        bold: true,
        colorTexto: COLOR.azul,
      }
    );
  }

  agregarTexto(
    pdf,
    nombre,
    41,
    18,
    {
      size: 15,
      bold: true,
      colorTexto: COLOR.blanco,
      maxWidth: 148,
    }
  );

  agregarTexto(
    pdf,
    "INFORME DE LABORATORIO CLÍNICO",
    41,
    25,
    {
      size: 7,
      colorTexto: COLOR.blanco,
    }
  );
}

// =====================================================
// TÍTULOS
// =====================================================

function dibujarTituloPrincipal(pdf, y) {
  agregarTexto(
    pdf,
    "INFORME DE RESULTADOS",
    15,
    y,
    {
      size: 15,
      bold: true,
      colorTexto: COLOR.azul,
    }
  );

  agregarTexto(
    pdf,
    "Resultados clínicos registrados y validados",
    15,
    y + 6,
    {
      size: 8,
      colorTexto: COLOR.gris,
    }
  );

  borde(pdf, COLOR.borde);

  pdf.line(
    15,
    y + 10,
    195,
    y + 10
  );

  return y + 17;
}

function dibujarTituloSeccion(
  pdf,
  titulo,
  y
) {
  relleno(pdf, COLOR.azul);

  pdf.rect(
    15,
    y - 4,
    2.5,
    9,
    "F"
  );

  agregarTexto(
    pdf,
    titulo,
    22,
    y + 2,
    {
      size: 10.5,
      bold: true,
      colorTexto: COLOR.azul,
    }
  );

  return y + 10;
}

// =====================================================
// INFORMACIÓN DEL LABORATORIO
// =====================================================

function dibujarDatosLaboratorio(
  pdf,
  laboratorio,
  y
) {
  const datos = [
    [
      "Dirección",
      primero(
        laboratorio?.direccion,
        laboratorio?.ubicacion
      ),
    ],
    [
      "Teléfono",
      primero(
        laboratorio?.telefono,
        laboratorio?.celular
      ),
    ],
    [
      "Correo electrónico",
      primero(
        laboratorio?.email,
        laboratorio?.correo
      ),
    ],
  ].filter(([, valor]) => valor);

  if (datos.length === 0) {
    return y;
  }

  const altura = Math.max(
    22,
    9 + datos.length * 5.3
  );

  relleno(pdf, COLOR.fondo);

  pdf.roundedRect(
    15,
    y,
    180,
    altura,
    3,
    3,
    "F"
  );

  let lineaY = y + 7;

  datos.forEach(([etiqueta, valor]) => {
    agregarTexto(
      pdf,
      `${etiqueta}: ${valor}`,
      21,
      lineaY,
      {
        size: 8,
        colorTexto: COLOR.azulOscuro,
        maxWidth: 166,
      }
    );

    lineaY += 5.3;
  });

  return y + altura + 8;
}

// =====================================================
// INFORMACIÓN DEL PACIENTE
// =====================================================

function dibujarDatosPaciente(
  pdf,
  informe,
  y
) {
  y = dibujarTituloSeccion(
    pdf,
    "INFORMACIÓN DEL PACIENTE",
    y
  );

  const paciente = informe.paciente || {};

  const ancho = 180;
  const alto = 36;

  relleno(pdf, COLOR.fondo);
  borde(pdf, COLOR.borde);

  pdf.roundedRect(
    15,
    y,
    ancho,
    alto,
    3,
    3,
    "FD"
  );

  const campos = [
    {
      etiqueta: "PACIENTE",
      valor: nombrePaciente(paciente),
      x: 21,
      y: y + 8,
    },
    {
      etiqueta: "DOCUMENTO DE IDENTIDAD",
      valor: primero(
        paciente.ci,
        paciente.carnet,
        paciente.carnetIdentidad,
        "No registrado"
      ),
      x: 111,
      y: y + 8,
    },
    {
      etiqueta: "FECHA DE VALIDACIÓN",
      valor: fechaVisible(
        informe.fechaValidacion
      ),
      x: 21,
      y: y + 25,
    },
    {
      etiqueta: "ESTADO DEL INFORME",
      valor: "Validado",
      x: 111,
      y: y + 25,
    },
  ];

  campos.forEach((campo) => {
    agregarTexto(
      pdf,
      campo.etiqueta,
      campo.x,
      campo.y,
      {
        size: 7,
        colorTexto: COLOR.gris,
      }
    );

    agregarTexto(
      pdf,
      campo.valor,
      campo.x,
      campo.y + 5,
      {
        size: 8.5,
        bold: true,
        colorTexto: COLOR.texto,
        maxWidth: 78,
      }
    );
  });

  return y + alto + 9;
}

// =====================================================
// BARRA DEL ANÁLISIS
// =====================================================

function dibujarBarraAnalisis(
  pdf,
  resultado,
  indice,
  y
) {
  relleno(pdf, COLOR.fondoAzul);
  borde(pdf, COLOR.borde);

  pdf.roundedRect(
    15,
    y,
    180,
    15,
    3,
    3,
    "FD"
  );

  relleno(pdf, COLOR.azul);

  pdf.roundedRect(
    19,
    y + 3,
    12,
    9,
    2,
    2,
    "F"
  );

  agregarTexto(
    pdf,
    String(indice + 1).padStart(2, "0"),
    21.3,
    y + 9,
    {
      size: 8,
      bold: true,
      colorTexto: COLOR.blanco,
    }
  );

  agregarTexto(
    pdf,
    primero(
      resultado.analisisNombre,
      resultado.nombreAnalisis,
      "Análisis clínico"
    ),
    36,
    y + 9,
    {
      size: 9.5,
      bold: true,
      colorTexto: COLOR.azul,
      maxWidth: 153,
    }
  );

  return y + 17;
}

// =====================================================
// TABLA DE RESULTADOS
// =====================================================

function dibujarTablaResultados(
  pdf,
  resultado,
  y
) {
  const parametros = Array.isArray(
    resultado.parametros
  )
    ? resultado.parametros
    : [];

  const filas = parametros.map((parametro) => [
    primero(
      parametro.nombreParametro,
      parametro.nombre,
      "Parámetro"
    ),

    primero(
      parametro.valor,
      parametro.valorResultado,
      "Sin resultado registrado"
    ),

    primero(
      parametro.unidad,
      "-"
    ),

    rangoReferencia(
      parametro.rangoReferencia ??
      parametro.referencia
    ),

    primero(
      parametro.observacion,
      parametro.observaciones,
      "-"
    ),
  ]);

  if (filas.length === 0) {
    filas.push([
      "Sin parámetros registrados",
      "-",
      "-",
      "-",
      "-",
    ]);
  }

  autoTable(pdf, {
    startY: y,

    head: [[
      "PARÁMETRO",
      "RESULTADO",
      "UNIDAD",
      "REFERENCIA",
      "OBSERVACIÓN",
    ]],

    body: filas,

    theme: "grid",

    margin: {
      left: 15,
      right: 15,
      top: 18,
      bottom: 20,
    },

    tableWidth: 180,

    columnStyles: {
      0: { cellWidth: 45 },
      1: { cellWidth: 27 },
      2: { cellWidth: 22 },
      3: { cellWidth: 36 },
      4: { cellWidth: 50 },
    },

    styles: {
      font: "helvetica",
      fontSize: 7.3,
      cellPadding: 2.4,
      textColor: COLOR.texto,
      lineColor: COLOR.borde,
      lineWidth: 0.2,
      overflow: "linebreak",
      valign: "middle",
    },

    headStyles: {
      fillColor: COLOR.azul,
      textColor: COLOR.blanco,
      fontStyle: "bold",
      fontSize: 7,
    },

    alternateRowStyles: {
      fillColor: COLOR.fondo,
    },

    didParseCell(data) {
      if (
        data.section === "body" &&
        data.column.index === 1
      ) {
        data.cell.styles.fontStyle = "bold";
      }
    },
  });

  return (
    pdf.lastAutoTable?.finalY || y
  ) + 5;
}

// =====================================================
// VALIDACIÓN DEL BIOQUÍMICO
// =====================================================

function dibujarValidacion(
  pdf,
  resultado,
  y
) {
  const nombre = primero(
    resultado.validadoPorNombre,
    resultado.nombreValidador,
    resultado.bioquimicoNombre,
    "No registrado"
  );

  const fecha = fechaVisible(
    resultado.fechaValidacion
  );

  relleno(pdf, COLOR.verdeFondo);

  pdf.roundedRect(
    15,
    y,
    180,
    25,
    3,
    3,
    "F"
  );

  agregarTexto(
    pdf,
    "RESULTADO VALIDADO",
    20,
    y + 7,
    {
      size: 8,
      bold: true,
      colorTexto: COLOR.verde,
    }
  );

  agregarTexto(
    pdf,
    `Validado por: ${nombre}`,
    20,
    y + 14,
    {
      size: 8,
      colorTexto: COLOR.texto,
    }
  );

  agregarTexto(
    pdf,
    `Fecha: ${fecha}`,
    20,
    y + 20,
    {
      size: 7.5,
      colorTexto: COLOR.gris,
    }
  );

  return y + 30;
}

// =====================================================
// PIE DE PÁGINA
// =====================================================

function dibujarPie(
  pdf,
  laboratorio,
  pagina,
  totalPaginas
) {
  const altura = pdf.internal.pageSize.getHeight();

  borde(pdf, COLOR.borde);

  pdf.line(
    15,
    altura - 22,
    195,
    altura - 22
  );

  agregarTexto(
    pdf,
    primero(
      laboratorio?.nombreVisible,
      laboratorio?.nombre,
      "Laboratorio Clínico"
    ),
    15,
    altura - 16,
    {
      size: 8,
      bold: true,
      colorTexto: COLOR.azul,
    }
  );

  agregarTexto(
    pdf,
    "Documento generado por el sistema de gestión clínica.",
    15,
    altura - 11,
    {
      size: 7,
      colorTexto: COLOR.gris,
    }
  );

  agregarTexto(
    pdf,
    `Página ${pagina} de ${totalPaginas}`,
    169,
    altura - 15,
    {
      size: 7,
      colorTexto: COLOR.gris,
    }
  );
}

// =====================================================
// GENERAR PDF COMPLETO
// =====================================================

export async function generarPDFResultados({
  laboratorio,
  informe,
}) {
  if (!informe) {
    throw new Error(
      "Selecciona un informe para generar el PDF."
    );
  }

  const resultados = Array.isArray(
    informe.resultados
  )
    ? informe.resultados
    : [];

  if (resultados.length === 0) {
    throw new Error(
      "El informe no contiene resultados clínicos."
    );
  }

  const pdf = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: "a4",
    compress: true,
  });

  const logoUrl = primero(
    laboratorio?.logoUrl,
    laboratorio?.logo
  );

  const logo = await cargarLogo(logoUrl);

  dibujarEncabezado(
    pdf,
    laboratorio,
    logo
  );

  let y = 54;

  y = dibujarTituloPrincipal(
    pdf,
    y
  );

  y = dibujarDatosLaboratorio(
    pdf,
    laboratorio,
    y
  );

  y = dibujarDatosPaciente(
    pdf,
    informe,
    y
  );

  y = dibujarTituloSeccion(
    pdf,
    "RESULTADOS DE LOS ANÁLISIS",
    y
  );

  // ===================================================
  // RECORRER ANÁLISIS
  // ===================================================

  resultados.forEach((resultado, indice) => {
    // Evita comenzar un análisis
    // demasiado cerca del final de página.

    if (y > 235) {
      pdf.addPage();
      y = 19;
    }

    y = dibujarBarraAnalisis(
      pdf,
      resultado,
      indice,
      y
    );

    y = dibujarTablaResultados(
      pdf,
      resultado,
      y
    );

    if (y > 245) {
      pdf.addPage();
      y = 19;
    }

    y = dibujarValidacion(
      pdf,
      resultado,
      y
    );

    y += 5;
  });

  // ===================================================
  // NOTA INSTITUCIONAL
  // ===================================================

  if (y > 251) {
    pdf.addPage();
    y = 19;
  }

  agregarTexto(
    pdf,
    "Este documento presenta los resultados clínicos registrados y validados en el sistema del laboratorio.",
    15,
    y + 5,
    {
      size: 7.5,
      colorTexto: COLOR.gris,
      maxWidth: 177,
    }
  );

  // ===================================================
  // PIE DE TODAS LAS PÁGINAS
  // ===================================================

  const totalPaginas =
    pdf.internal.getNumberOfPages();

  for (
    let pagina = 1;
    pagina <= totalPaginas;
    pagina++
  ) {
    pdf.setPage(pagina);

    dibujarPie(
      pdf,
      laboratorio,
      pagina,
      totalPaginas
    );
  }

  // ===================================================
  // GUARDAR
  // ===================================================

  const nombre = nombrePaciente(
    informe.paciente
  )
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, "_")
    .slice(0, 45);

  const fecha = new Date()
    .toISOString()
    .slice(0, 10);

  const nombreArchivo =
    `Informe_Resultados_${nombre}_${fecha}.pdf`;

  pdf.save(nombreArchivo);

  return nombreArchivo;
}