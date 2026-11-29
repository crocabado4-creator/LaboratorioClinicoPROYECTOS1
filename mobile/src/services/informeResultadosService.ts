import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  where,
  type DocumentData,
} from "firebase/firestore";

import { auth, db } from "../firebase/firebase";

// =====================================================
// TIPOS
// =====================================================

type Registro = Record<string, any>;

export type ParametroInforme = {
  id: string;
  nombre: string;
  valor: string;
  unidad: string;
  referencia: string;
  observacion: string;
};

export type InformeClinico = {
  id: string;

  laboratorioId: string;
  laboratorioNombre: string;
  laboratorioLogo: string;
  laboratorioDireccion: string;
  laboratorioTelefono: string;
  laboratorioCorreo: string;

  pacienteId: string;
  pacienteNombre: string;
  pacienteCI: string;
  pacienteEdad: string;
  pacienteSexo: string;
  pacienteCorreo: string;

  analisisId: string;
  analisisNombre: string;

  ordenId: string;
  numeroOrden: string;

  muestraId: string;
  numeroMuestra: string;
  tipoMuestra: string;
  fechaToma: string;

  valorResultado: string;
  unidad: string;
  referencia: string;
  observaciones: string;

  estado: string;
  fechaRegistro: string;
  fechaValidacion: string;
  validadoPorNombre: string;

  parametros: ParametroInforme[];
};

// =====================================================
// FUNCIONES GENERALES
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
    const resultado = texto(valor);

    if (resultado !== "") {
      return resultado;
    }
  }

  return "";
}

function normalizar(valor: unknown): string {
  return texto(valor)
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function fecha(valor: any): string {
  if (!valor) {
    return "-";
  }

  try {
    let resultado: Date;

    if (typeof valor.toDate === "function") {
      resultado = valor.toDate();
    } else if (typeof valor.seconds === "number") {
      resultado = new Date(valor.seconds * 1000);
    } else {
      resultado = new Date(valor);
    }

    if (Number.isNaN(resultado.getTime())) {
      return texto(valor) || "-";
    }

    return resultado.toLocaleString("es-BO");
  } catch {
    return "-";
  }
}

function fechaMilisegundos(valor: any): number {
  if (!valor) {
    return 0;
  }

  try {
    if (typeof valor.toMillis === "function") {
      return valor.toMillis();
    }

    if (typeof valor.toDate === "function") {
      return valor.toDate().getTime();
    }

    if (typeof valor.seconds === "number") {
      return valor.seconds * 1000;
    }

    const resultado = new Date(valor).getTime();

    return Number.isNaN(resultado) ? 0 : resultado;
  } catch {
    return 0;
  }
}

// =====================================================
// ESTADO DEL RESULTADO
// =====================================================

function estadoValidado(datos: Registro): boolean {
  const estado = normalizar(
    primero(
      datos.estado,
      datos.estadoResultado,
      datos.estadoValidacion
    )
  );

  return (
    datos.validado === true ||
    [
      "validado",
      "finalizado",
      "completado",
      "entregado",
    ].includes(estado)
  );
}

// =====================================================
// OBTENER VALOR DEL RESULTADO
// =====================================================

function obtenerValor(datos: Registro): string {
  return primero(
    datos.valorResultado,
    datos.resultado,
    datos.valor,
    datos.valorRegistrado,
    datos.resultadoFinal,
    datos.valorObtenido,
    datos.valorMedido,
    datos.medicion
  );
}

// =====================================================
// OBTENER UNIDAD
// =====================================================

function obtenerUnidad(datos: Registro): string {
  return primero(
    datos.unidad,
    datos.unidadMedida,
    datos.unidades,
    datos.unidadResultado
  );
}

// =====================================================
// OBTENER REFERENCIA
// =====================================================

function obtenerReferencia(datos: Registro): string {
  const campos = [
    datos.rangoReferencia,
    datos.referencia,
    datos.valorReferencia,
    datos.valoresReferencia,
    datos.rangoNormal,
    datos.rango,
    datos.intervaloReferencia,
    datos.intervaloNormal,
    datos.valorNormal,
  ];

  for (const campo of campos) {
    if (
      campo === null ||
      campo === undefined
    ) {
      continue;
    }

    if (
      typeof campo === "string" ||
      typeof campo === "number"
    ) {
      const valor = texto(campo);

      if (valor) {
        return valor;
      }
    }

    if (
      typeof campo === "object" &&
      !Array.isArray(campo)
    ) {
      const descripcion = primero(
        campo.textoReferencia,
        campo.texto,
        campo.descripcion,
        campo.referencia
      );

      if (descripcion) {
        return descripcion;
      }

      const minimo = primero(
        campo.minimo,
        campo.min,
        campo.valorMinimo,
        campo.desde
      );

      const maximo = primero(
        campo.maximo,
        campo.max,
        campo.valorMaximo,
        campo.hasta
      );

      if (minimo && maximo) {
        return `${minimo} - ${maximo}`;
      }

      if (minimo) {
        return `Desde ${minimo}`;
      }

      if (maximo) {
        return `Hasta ${maximo}`;
      }
    }
  }

  const minimo = primero(
    datos.valorMinimo,
    datos.minimo,
    datos.min
  );

  const maximo = primero(
    datos.valorMaximo,
    datos.maximo,
    datos.max
  );

  if (minimo && maximo) {
    return `${minimo} - ${maximo}`;
  }

  if (minimo) {
    return `Desde ${minimo}`;
  }

  if (maximo) {
    return `Hasta ${maximo}`;
  }

  return "";
}

// =====================================================
// CONVERTIR PARÁMETRO
// =====================================================

function convertirParametro(
  datos: Registro,
  id: string
): ParametroInforme {
  return {
    id: primero(
      datos.parametroId,
      datos.idParametro,
      datos.id,
      id
    ),

    nombre: primero(
      datos.nombreParametro,
      datos.parametroNombre,
      datos.nombre,
      datos.parametro,
      datos.analito,
      "Parámetro"
    ),

    valor: obtenerValor(datos),

    unidad: obtenerUnidad(datos),

    referencia: obtenerReferencia(datos),

    observacion: primero(
      datos.observacion,
      datos.observaciones,
      datos.nota,
      datos.comentario
    ),
  };
}

// =====================================================
// CONVERTIR LISTAS DE PARÁMETROS
// =====================================================

function convertirColeccion(
  origen: unknown
): ParametroInforme[] {
  if (Array.isArray(origen)) {
    return origen.map((item, indice) => {
      const datos =
        item &&
        typeof item === "object"
          ? item
          : { valor: item };

      return convertirParametro(
        datos,
        String(indice)
      );
    });
  }

  if (
    origen &&
    typeof origen === "object"
  ) {
    return Object.entries(origen).map(
      ([id, item]) => {
        const datos =
          item &&
          typeof item === "object"
            ? item
            : { valor: item };

        return convertirParametro(datos, id);
      }
    );
  }

  return [];
}

// =====================================================
// COMBINAR PARÁMETROS SIN DUPLICADOS
// =====================================================

function combinarParametros(
  configurados: ParametroInforme[],
  registrados: ParametroInforme[]
): ParametroInforme[] {
  const resultado: ParametroInforme[] = [];

  const utilizados = new Set<number>();

  for (const configurado of configurados) {
    const indice = registrados.findIndex(
      (registrado, posicion) => {
        if (utilizados.has(posicion)) {
          return false;
        }

        const idIgual =
          normalizar(configurado.id) !== "" &&
          normalizar(configurado.id) ===
            normalizar(registrado.id);

        const nombreIgual =
          normalizar(configurado.nombre) !== "" &&
          normalizar(configurado.nombre) ===
            normalizar(registrado.nombre);

        return idIgual || nombreIgual;
      }
    );

    if (indice === -1) {
      resultado.push(configurado);
      continue;
    }

    utilizados.add(indice);

    const registrado = registrados[indice];

    resultado.push({
      id: configurado.id,

      nombre:
        configurado.nombre !== "Parámetro"
          ? configurado.nombre
          : registrado.nombre,

      valor:
        registrado.valor ||
        configurado.valor,

      unidad:
        registrado.unidad ||
        configurado.unidad,

      referencia:
        registrado.referencia ||
        configurado.referencia,

      observacion:
        registrado.observacion ||
        configurado.observacion,
    });
  }

  registrados.forEach((registrado, indice) => {
    if (utilizados.has(indice)) {
      return;
    }

    const existente = resultado.findIndex(
      (parametro) => {
        const idIgual =
          normalizar(parametro.id) !== "" &&
          normalizar(parametro.id) ===
            normalizar(registrado.id);

        const nombreIgual =
          normalizar(parametro.nombre) !== "" &&
          normalizar(parametro.nombre) ===
            normalizar(registrado.nombre);

        return idIgual || nombreIgual;
      }
    );

    if (existente >= 0) {
      const anterior = resultado[existente];

      resultado[existente] = {
        ...anterior,

        valor:
          registrado.valor ||
          anterior.valor,

        unidad:
          registrado.unidad ||
          anterior.unidad,

        referencia:
          registrado.referencia ||
          anterior.referencia,

        observacion:
          registrado.observacion ||
          anterior.observacion,
      };
    } else {
      resultado.push(registrado);
    }
  });

  return resultado;
}

// =====================================================
// USUARIO Y LABORATORIO ACTUAL
// =====================================================

async function obtenerLaboratorioId(): Promise<string> {
  const usuario = auth.currentUser;

  if (!usuario) {
    throw new Error(
      "Debes iniciar sesión para consultar los informes."
    );
  }

  const snapshot = await getDoc(
    doc(db, "usuarios", usuario.uid)
  );

  if (!snapshot.exists()) {
    throw new Error(
      "No se encontró tu usuario en Firestore."
    );
  }

  const datos = snapshot.data();

  // La regla usuarioActivo() de Firestore
  // exige explícitamente activo == true.

  if (datos.activo !== true) {
    throw new Error(
      "Tu usuario no tiene activo: true en Firestore. " +
      "El administrador debe verificar el estado de tu cuenta."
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

  return laboratorioId;
}

// =====================================================
// CONSULTAR DOCUMENTO OPCIONAL
// =====================================================

async function obtenerDocumento(
  coleccionNombre: string,
  id: string,
  laboratorioId: string
): Promise<Registro> {
  if (!id) {
    return {};
  }

  try {
    const snapshot = await getDoc(
      doc(db, coleccionNombre, id)
    );

    if (!snapshot.exists()) {
      return {};
    }

    const datos = snapshot.data();

    // Nunca utilizar documentos de otro laboratorio.

    if (
      datos.laboratorioId &&
      texto(datos.laboratorioId) !==
        laboratorioId
    ) {
      console.warn(
        `[INFORMES] Documento de otro laboratorio: ${coleccionNombre}/${id}`
      );

      return {};
    }

    return datos;
  } catch (error: any) {
    console.warn(
      `[INFORMES] No se pudo consultar ${coleccionNombre}/${id}`,
      error?.code || error?.message
    );

    return {};
  }
}

// =====================================================
// INFORMACIÓN DEL LABORATORIO
// =====================================================

async function obtenerLaboratorio(
  laboratorioId: string
): Promise<Registro> {
  const datos = await obtenerDocumento(
    "laboratorios",
    laboratorioId,
    laboratorioId
  );

  const personalizacion =
    datos.personalizacion &&
    typeof datos.personalizacion === "object"
      ? datos.personalizacion
      : {};

  const configuracion =
    datos.configuracion &&
    typeof datos.configuracion === "object"
      ? datos.configuracion
      : {};

  return {
    nombre: primero(
      personalizacion.nombreLaboratorio,
      personalizacion.nombre,
      configuracion.nombreLaboratorio,
      datos.nombreVisible,
      datos.nombreLaboratorio,
      datos.nombre,
      "Laboratorio Clínico"
    ),

    logo: primero(
      personalizacion.logoUrl,
      personalizacion.logoURL,
      personalizacion.logo,
      configuracion.logoUrl,
      configuracion.logo,
      datos.logoUrl,
      datos.logoURL,
      datos.logo,
      datos.logotipo,
      datos.imagenURL
    ),

    direccion: primero(
      personalizacion.direccion,
      configuracion.direccion,
      datos.direccionCompleta,
      datos.direccion,
      datos.ubicacion
    ),

    telefono: primero(
      personalizacion.telefono,
      configuracion.telefono,
      datos.telefono,
      datos.celular
    ),

    correo: primero(
      personalizacion.correo,
      personalizacion.email,
      configuracion.correo,
      datos.correo,
      datos.email
    ),
  };
}

// =====================================================
// INFORMACIÓN DEL PACIENTE
// =====================================================

async function obtenerPaciente(
  pacienteId: string,
  laboratorioId: string
): Promise<Registro> {
  const datos = await obtenerDocumento(
    "pacientes",
    pacienteId,
    laboratorioId
  );

  let edad = primero(
    datos.edad,
    datos.edadAnios
  );

  if (!edad && datos.fechaNacimiento) {
    try {
      const nacimiento =
        typeof datos.fechaNacimiento.toDate ===
        "function"
          ? datos.fechaNacimiento.toDate()
          : new Date(datos.fechaNacimiento);

      if (!Number.isNaN(nacimiento.getTime())) {
        const hoy = new Date();

        let anios =
          hoy.getFullYear() -
          nacimiento.getFullYear();

        const diferenciaMes =
          hoy.getMonth() -
          nacimiento.getMonth();

        if (
          diferenciaMes < 0 ||
          (
            diferenciaMes === 0 &&
            hoy.getDate() < nacimiento.getDate()
          )
        ) {
          anios--;
        }

        edad = String(Math.max(0, anios));
      }
    } catch {
      edad = "";
    }
  }

  return {
    nombre: primero(
      datos.nombreCompleto,
      datos.nombrePaciente,
      [
        texto(datos.nombres),
        texto(datos.apellidos),
      ]
        .filter(Boolean)
        .join(" "),
      [
        texto(datos.nombre),
        texto(datos.apellido),
      ]
        .filter(Boolean)
        .join(" "),
      "Paciente no identificado"
    ),

    ci: primero(
      datos.ci,
      datos.carnet,
      datos.numeroDocumento
    ),

    edad: edad
      ? edad.toLowerCase().includes("año")
        ? edad
        : `${edad} años`
      : "",

    sexo: primero(
      datos.sexo,
      datos.genero
    ),

    correo: primero(
      datos.correo,
      datos.email,
      datos.correoElectronico
    ),
  };
}

// =====================================================
// PARÁMETROS CONFIGURADOS DEL ANÁLISIS
// =====================================================

async function obtenerParametrosAnalisis(
  analisisId: string,
  laboratorioId: string
): Promise<ParametroInforme[]> {
  if (!analisisId) {
    return [];
  }

  const analisis = await obtenerDocumento(
    "analisis",
    analisisId,
    laboratorioId
  );

  const configurados: ParametroInforme[] = [];

  const campos = [
    analisis.parametros,
    analisis.parametrosConfigurados,
    analisis.valoresReferencia,
  ];

  for (const campo of campos) {
    configurados.push(
      ...convertirColeccion(campo)
    );
  }

  // Consulta complementaria.
  // Si Firestore la rechaza, conservar lo que
  // ya estaba guardado en el análisis.

  try {
    const snapshot = await getDocs(
      collection(
        db,
        "analisis",
        analisisId,
        "parametros"
      )
    );

    snapshot.docs.forEach((documento) => {
      const datos = documento.data();

      if (datos.activo !== false) {
        configurados.push(
          convertirParametro(
            datos,
            documento.id
          )
        );
      }
    });
  } catch (error: any) {
    console.warn(
      `[INFORMES] Parámetros del análisis ${analisisId} no disponibles:`,
      error?.code || error?.message
    );
  }

  return combinarParametros(
    [],
    configurados
  );
}

// =====================================================
// VALORES REGISTRADOS DEL RESULTADO
// =====================================================

async function obtenerParametrosResultado(
  resultadoId: string,
  datosResultado: Registro,
  laboratorioId: string
): Promise<ParametroInforme[]> {
  const registrados: ParametroInforme[] = [];

  const campos = [
    datosResultado.parametros,
    datosResultado.valores,
    datosResultado.resultadosParametros,
    datosResultado.detalleResultados,
  ];

  for (const campo of campos) {
    registrados.push(
      ...convertirColeccion(campo)
    );
  }

  // Leer valores guardados en la subcolección.

  try {
    const snapshot = await getDocs(
      collection(
        db,
        "resultados",
        resultadoId,
        "valores"
      )
    );

    snapshot.docs.forEach((documento) => {
      registrados.push(
        convertirParametro(
          documento.data(),
          documento.id
        )
      );
    });
  } catch (error: any) {
    console.warn(
      `[INFORMES] Valores del resultado ${resultadoId} no disponibles:`,
      error?.code || error?.message
    );
  }

  const configurados =
    await obtenerParametrosAnalisis(
      texto(datosResultado.analisisId),
      laboratorioId
    );

  return combinarParametros(
    configurados,
    registrados
  );
}

// =====================================================
// CONSTRUIR INFORME
// =====================================================

async function construirInforme(
  resultadoId: string,
  datos: Registro,
  laboratorioId: string
): Promise<InformeClinico> {
  // Las consultas complementarias están protegidas.
  // Un paciente, muestra o parámetro no accesible
  // no debe impedir construir el resultado principal.

  const [
    laboratorio,
    paciente,
    orden,
    muestra,
    analisis,
    parametrosRegistrados,
  ] = await Promise.all([
    obtenerLaboratorio(laboratorioId),

    obtenerPaciente(
      texto(datos.pacienteId),
      laboratorioId
    ),

    obtenerDocumento(
      "ordenes",
      texto(datos.ordenId),
      laboratorioId
    ),

    obtenerDocumento(
      "muestras",
      texto(datos.muestraId),
      laboratorioId
    ),

    obtenerDocumento(
      "analisis",
      texto(datos.analisisId),
      laboratorioId
    ),

    obtenerParametrosResultado(
      resultadoId,
      datos,
      laboratorioId
    ),
  ]);

  const analisisNombre = primero(
    datos.analisisNombre,
    datos.nombreAnalisis,
    analisis.nombre,
    analisis.nombreAnalisis,
    "Análisis clínico"
  );

  const valorGeneral = obtenerValor(datos);

  const unidadGeneral = primero(
    obtenerUnidad(datos),
    obtenerUnidad(analisis)
  );

  const referenciaGeneral = primero(
    obtenerReferencia(datos),
    obtenerReferencia(analisis)
  );

  const parametros = [
    ...parametrosRegistrados,
  ];

  // Agregar el resultado general únicamente
  // cuando exista y no esté registrado
  // como parámetro con el mismo nombre y valor.

  if (valorGeneral) {
    const existe = parametros.some(
      (parametro) =>
        normalizar(parametro.nombre) ===
          normalizar(analisisNombre) &&
        parametro.valor === valorGeneral
    );

    if (!existe) {
      parametros.unshift({
        id: `general-${resultadoId}`,

        nombre: analisisNombre,

        valor: valorGeneral,

        unidad: unidadGeneral,

        referencia: referenciaGeneral,

        observacion: primero(
          datos.observacion,
          datos.observaciones
        ),
      });
    }
  }

  // Si no existe ningún parámetro,
  // mostrar el resultado general disponible.

  if (parametros.length === 0) {
    parametros.push({
      id: `general-${resultadoId}`,

      nombre: analisisNombre,

      valor: valorGeneral,

      unidad: unidadGeneral,

      referencia: referenciaGeneral,

      observacion: primero(
        datos.observacion,
        datos.observaciones
      ),
    });
  }

  const parametrosCompletos = parametros.map(
    (parametro) => {
      if (
        normalizar(parametro.nombre) ===
        normalizar(analisisNombre)
      ) {
        return {
          ...parametro,

          unidad:
            parametro.unidad ||
            unidadGeneral,

          referencia:
            parametro.referencia ||
            referenciaGeneral,
        };
      }

      return parametro;
    }
  );

  return {
    id: resultadoId,

    laboratorioId,

    laboratorioNombre: primero(
      laboratorio.nombre,
      "Laboratorio Clínico"
    ),

    laboratorioLogo: texto(
      laboratorio.logo
    ),

    laboratorioDireccion: texto(
      laboratorio.direccion
    ),

    laboratorioTelefono: texto(
      laboratorio.telefono
    ),

    laboratorioCorreo: texto(
      laboratorio.correo
    ),

    pacienteId: texto(
      datos.pacienteId
    ),

    pacienteNombre: primero(
      datos.pacienteNombre,
      paciente.nombre
    ),

    pacienteCI: primero(
      datos.pacienteCI,
      paciente.ci
    ),

    pacienteEdad: texto(
      paciente.edad
    ),

    pacienteSexo: texto(
      paciente.sexo
    ),

    pacienteCorreo: texto(
      paciente.correo
    ),

    analisisId: texto(
      datos.analisisId
    ),

    analisisNombre,

    ordenId: texto(
      datos.ordenId
    ),

    numeroOrden: primero(
      orden.numeroOrden,
      orden.codigoOrden,
      datos.numeroOrden,
      datos.ordenId
    ),

    muestraId: texto(
      datos.muestraId
    ),

    numeroMuestra: primero(
      muestra.numeroMuestra,
      muestra.codigoMuestra,
      muestra.codigo,
      datos.numeroMuestra,
      datos.muestraId
    ),

    tipoMuestra: primero(
      muestra.tipoMuestra,
      muestra.tipo,
      datos.tipoMuestra
    ),

    fechaToma: fecha(
      muestra.fechaToma ||
      muestra.fechaRegistro ||
      datos.fechaToma
    ),

    valorResultado: valorGeneral,

    unidad: unidadGeneral,

    referencia: referenciaGeneral,

    observaciones: primero(
      datos.observaciones,
      datos.observacion
    ),

    estado: primero(
      datos.estado,
      datos.estadoResultado,
      "validado"
    ),

    fechaRegistro: fecha(
      datos.fechaRegistro ||
      datos.fecha
    ),

    fechaValidacion: fecha(
      datos.fechaValidacion ||
      datos.validadoEn
    ),

    validadoPorNombre: primero(
      datos.validadoPorNombre,
      datos.nombreValidador,
      datos.bioquimicoNombre
    ),

    parametros: parametrosCompletos,
  };
}

// =====================================================
// OBTENER INFORME INDIVIDUAL
// =====================================================

export async function obtenerInformeFinalizado(
  resultadoId: string
): Promise<InformeClinico> {
  const laboratorioId =
    await obtenerLaboratorioId();

  if (!resultadoId) {
    throw new Error(
      "No se indicó el resultado."
    );
  }

  const snapshot = await getDoc(
    doc(
      db,
      "resultados",
      resultadoId
    )
  );

  if (!snapshot.exists()) {
    throw new Error(
      "No se encontró el resultado clínico."
    );
  }

  const datos = snapshot.data();

  if (
    texto(datos.laboratorioId) !==
    laboratorioId
  ) {
    throw new Error(
      "El resultado pertenece a otro laboratorio."
    );
  }

  if (!estadoValidado(datos)) {
    throw new Error(
      "El resultado todavía no está validado."
    );
  }

  return construirInforme(
    snapshot.id,
    datos,
    laboratorioId
  );
}

// =====================================================
// OBTENER INFORMES POR ORDEN
// =====================================================

export async function obtenerInformesPorOrden(
  ordenId: string
): Promise<InformeClinico[]> {
  const laboratorioId =
    await obtenerLaboratorioId();

  if (!ordenId) {
    throw new Error(
      "No se indicó la orden."
    );
  }

  // Solo una condición de consulta.
  // El filtrado por orden se realiza después,
  // evitando la necesidad de un índice compuesto.

  const snapshot = await getDocs(
    query(
      collection(db, "resultados"),
      where(
        "laboratorioId",
        "==",
        laboratorioId
      )
    )
  );

  const documentos = snapshot.docs.filter(
    (documento) => {
      const datos = documento.data();

      return (
        texto(datos.ordenId) === ordenId &&
        estadoValidado(datos)
      );
    }
  );

  // A diferencia del código anterior,
  // una consulta individual no interrumpe
  // automáticamente todas las demás.

  const procesados = await Promise.allSettled(
    documentos.map((documento) =>
      construirInforme(
        documento.id,
        documento.data(),
        laboratorioId
      )
    )
  );

  const informes: InformeClinico[] = [];

  procesados.forEach((resultado, indice) => {
    if (resultado.status === "fulfilled") {
      informes.push(resultado.value);
    } else {
      console.warn(
        `[INFORMES] No se pudo completar ${documentos[indice].id}:`,
        resultado.reason
      );
    }
  });

  return informes;
}

// =====================================================
// LISTAR INFORMES FINALIZADOS
// =====================================================

export async function listarInformesFinalizados():
  Promise<InformeClinico[]> {
  const laboratorioId =
    await obtenerLaboratorioId();

  // CONSULTA PRINCIPAL
  //
  // Debe estar autorizada por las reglas de
  // Firestore del laboratorio correspondiente.
  //
  // No se omite esta comprobación de seguridad.

  let snapshot;

  try {
    snapshot = await getDocs(
      query(
        collection(db, "resultados"),
        where(
          "laboratorioId",
          "==",
          laboratorioId
        )
      )
    );
  } catch (error: any) {
    console.error(
      "[INFORMES] Falló la consulta principal:",
      error?.code,
      error?.message
    );

    throw error;
  }

  const documentos = snapshot.docs
    .filter((documento) =>
      estadoValidado(documento.data())
    )
    .sort((a, b) => {
      const fechaA = fechaMilisegundos(
        a.data().fechaValidacion ||
        a.data().fechaRegistro
      );

      const fechaB = fechaMilisegundos(
        b.data().fechaValidacion ||
        b.data().fechaRegistro
      );

      return fechaB - fechaA;
    });

  // Procesar todos los informes sin dejar que
  // un error individual descarte el resto.

  const procesados = await Promise.allSettled(
    documentos.map((documento) =>
      construirInforme(
        documento.id,
        documento.data(),
        laboratorioId
      )
    )
  );

  const informes: InformeClinico[] = [];

  procesados.forEach((resultado, indice) => {
    if (resultado.status === "fulfilled") {
      informes.push(resultado.value);
    } else {
      console.warn(
        `[INFORMES] No se pudo completar el resultado ${documentos[indice].id}:`,
        resultado.reason
      );
    }
  });

  console.log(
    "[INFORMES] Resultados validados encontrados:",
    documentos.length
  );

  console.log(
    "[INFORMES] Informes cargados correctamente:",
    informes.length
  );

  return informes;
}