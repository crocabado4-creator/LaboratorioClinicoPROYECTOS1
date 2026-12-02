import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  where,
} from "firebase/firestore";
import { db } from "../firebase/firebase";

function texto(v) {
  return v === null || v === undefined ? "" : String(v).trim();
}

function normalizar(v) {
  return texto(v).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

function tieneValor(v) {
  if (v === null || v === undefined || typeof v === "boolean" || typeof v === "object") {
    return false;
  }
  return ![
    "", "-", "—", "null", "undefined", "n/a", "sin rango",
    "sin referencia", "no registrada", "no registrado", "no configurado",
  ].includes(normalizar(v));
}

function primero(...valores) {
  return texto(valores.find(tieneValor));
}

function normalizarRango(r) {
  if (r === null || r === undefined) return "";
  if (typeof r !== "object") return tieneValor(r) ? texto(r) : "";
  if (Array.isArray(r)) return "";

  const min = [
    r.minimo, r.min, r.valorMinimo, r.rangoMinimo,
    r.limiteInferior, r.desde, r.referenciaMinima,
  ].find(tieneValor);
  const max = [
    r.maximo, r.max, r.valorMaximo, r.rangoMaximo,
    r.limiteSuperior, r.hasta, r.referenciaMaxima,
  ].find(tieneValor);
  const descripcion = primero(
    r.textoReferencia, r.valorReferencia, r.texto,
    r.referencia, r.valorNormal, r.resultadoEsperado
  );
  const tipo = normalizar(r.tipo ?? r.tipoRango);
  if (["texto", "textual", "cualitativo"].includes(tipo) && descripcion) {
    return descripcion;
  }
  if (tieneValor(min) && tieneValor(max)) return `${min} - ${max}`;
  if (tieneValor(min)) return `≥ ${min}`;
  if (tieneValor(max)) return `≤ ${max}`;
  return descripcion;
}

function referenciaDe(...fuentes) {
  for (const fuente of fuentes) {
    if (fuente === null || fuente === undefined) continue;
    const candidatos = typeof fuente === "object"
      ? [
          fuente.rangoReferencia, fuente.rangosReferencia,
          fuente.valoresReferencia, fuente.valorReferencia,
          fuente.referencia, fuente.rango, fuente.rangoReferencial,
          fuente.intervaloReferencia, fuente.valorNormal, fuente,
        ]
      : [fuente];
    for (const candidato of candidatos) {
      const valor = normalizarRango(candidato);
      if (valor) return valor;
    }
  }
  return "";
}

function unidadNormalizada(v) {
  return normalizar(v).replace(/\s+/g, "").replace(/^gr\//, "g/").replace(/μ/g, "µ");
}

function unidadesCompatibles(a, b) {
  if (!tieneValor(a) || !tieneValor(b)) return true;
  return unidadNormalizada(a) === unidadNormalizada(b);
}

function fechaMS(v) {
  if (!v) return 0;
  if (typeof v.toMillis === "function") return v.toMillis();
  if (typeof v.toDate === "function") return v.toDate().getTime();
  if (typeof v.seconds === "number") return v.seconds * 1000;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? 0 : d.getTime();
}

function finalizado(r) {
  return r.validado === true || ["validado", "finalizado"].includes(normalizar(r.estado));
}

async function leerDocumento(coleccion, id, laboratorioId) {
  if (!texto(id)) return null;
  const snap = await getDoc(doc(db, coleccion, texto(id)));
  if (!snap.exists()) return null;
  const datos = snap.data();
  if (datos.laboratorioId && texto(datos.laboratorioId) !== texto(laboratorioId)) {
    return null;
  }
  return { ...datos, id: snap.id };
}

async function leerCatalogo(laboratorioId) {
  const snap = await getDocs(
    query(collection(db, "analisis"), where("laboratorioId", "==", laboratorioId))
  );
  return snap.docs.map(d => ({ ...d.data(), id: d.id }));
}

function buscarAnalisis(resultado, catalogo) {
  const id = primero(
    resultado.analisisId, resultado.idAnalisis,
    resultado.analisis?.analisisId, resultado.analisis?.id
  );
  if (id) {
    return catalogo.find(a => texto(a.id) === id || texto(a.analisisId) === id) || null;
  }
  const nombre = normalizar(
    primero(resultado.analisisNombre, resultado.nombreAnalisis, resultado.analisis?.nombre)
  );
  if (!nombre) return null;
  const encontrados = catalogo.filter(
    a => normalizar(a.nombre ?? a.nombreAnalisis) === nombre
  );
  return encontrados.length === 1 ? encontrados[0] : null;
}

function arregloDatos(v) {
  if (Array.isArray(v)) return v.filter(x => x && typeof x === "object");
  if (v && typeof v === "object") {
    return Object.entries(v).map(([id, datos]) =>
      datos && typeof datos === "object"
        ? { ...datos, parametroId: primero(datos.parametroId, datos.id, id) }
        : { parametroId: id, valor: datos }
    );
  }
  return [];
}

async function parametrosConfigurados(analisis, laboratorioId) {
  if (!analisis?.id || texto(analisis.laboratorioId) !== texto(laboratorioId)) {
    return [];
  }

  const mapa = new Map();
  arregloDatos(analisis.parametros).forEach((p, i) => {
    const id = primero(p.parametroId, p.idParametro, p.id, p.nombre, p.nombreParametro) || `interno-${i}`;
    mapa.set(id, { ...p, parametroId: id });
  });

  try {
    const snap = await getDocs(collection(db, "analisis", analisis.id, "parametros"));
    snap.docs.forEach(d => {
      const datos = d.data();
      if (datos.laboratorioId && texto(datos.laboratorioId) !== laboratorioId) return;
      const id = primero(datos.parametroId, datos.idParametro, d.id);
      const anterior = mapa.get(id) || {};
      const combinado = { ...anterior, ...datos, id: d.id, parametroId: id };
      const referenciaAnterior = referenciaDe(anterior);
      if (!referenciaDe(datos) && referenciaAnterior) {
        combinado.rangoReferencia = referenciaAnterior;
      }
      mapa.set(id, combinado);
    });
  } catch (e) {
    console.warn("No se pudieron leer los parámetros del catálogo:", e?.message);
  }

  return [...mapa.values()];
}

function buscarParametro(p, configurados) {
  const id = primero(p.parametroId, p.idParametro, p.id);
  if (id && id !== "resultado-general") {
    const exacto = configurados.find(c =>
      [c.parametroId, c.idParametro, c.id].some(x => texto(x) === id)
    );
    if (exacto) return exacto;
  }

  const nombre = normalizar(primero(p.nombreParametro, p.nombre, p.parametro));
  if (!nombre || nombre === "parametro") return null;
  const coinciden = configurados.filter(c =>
    normalizar(primero(c.nombre, c.nombreParametro, c.parametro)) === nombre
  );
  return coinciden.length === 1 ? coinciden[0] : null;
}

function normalizarParametro(p) {
  return {
    ...p,
    parametroId: primero(p.parametroId, p.idParametro, p.id),
    nombreParametro: primero(p.nombreParametro, p.nombre, p.parametro) || "Parámetro",
    valor: primero(p.valor, p.resultado, p.valorResultado, p.valorObtenido) || "-",
    unidad: primero(p.unidad) || "-",
    rangoReferencia: referenciaDe(p),
    observacion: primero(p.observacion, p.observaciones),
  };
}

function completarReferencia(parametro, configurado) {
  const guardada = referenciaDe(parametro);
  if (guardada) {
    return { ...parametro, rangoReferencia: guardada };
  }

  if (!configurado) {
    return { ...parametro, rangoReferencia: "No registrada" };
  }

  const actual = referenciaDe(configurado);
  if (!actual) {
    return { ...parametro, rangoReferencia: "No registrada" };
  }

  if (!unidadesCompatibles(parametro.unidad, configurado.unidad)) {
    return {
      ...parametro,
      rangoReferencia: "No registrada (unidad incompatible)",
    };
  }

  return {
    ...parametro,
    unidad: tieneValor(parametro.unidad)
      ? parametro.unidad
      : primero(configurado.unidad) || "-",
    rangoReferencia: actual,
  };
}

async function valoresDelResultado(resultado) {
  const internos = [
    resultado.valores, resultado.parametros,
    resultado.valoresParametros, resultado.resultadosParametros,
  ].flatMap(arregloDatos);

  const snap = await getDocs(
    collection(db, "resultados", resultado.id, "valores")
  );
  const externos = snap.docs.map(d => ({ ...d.data(), id: d.id }));
  const mapa = new Map();

  [...internos, ...externos].forEach((datos, indice) => {
    if (![datos.valor, datos.resultado, datos.valorResultado, datos.valorObtenido].some(tieneValor)) {
      return;
    }
    const p = normalizarParametro(datos);
    const clave = p.parametroId || normalizar(p.nombreParametro) || `parametro-${indice}`;
    const anterior = mapa.get(clave);
    if (anterior && !referenciaDe(p) && referenciaDe(anterior)) {
      p.rangoReferencia = referenciaDe(anterior);
    }
    mapa.set(clave, p);
  });

  return [...mapa.values()];
}

function resultadoGeneral(resultado, analisis, configurados) {
  const p = normalizarParametro({
    parametroId: primero(resultado.parametroId, resultado.idParametro) || "resultado-general",
    nombreParametro: primero(
      resultado.nombreParametro, resultado.analisisNombre,
      resultado.nombreAnalisis, analisis?.nombre
    ) || "Resultado general",
    valor: primero(
      resultado.valorResultado, resultado.valor,
      resultado.resultado, resultado.valorObtenido
    ),
    unidad: resultado.unidad,
    rangoReferencia: referenciaDe(resultado, resultado.analisis),
    observacion: primero(resultado.observacion, resultado.observaciones),
  });

  if (referenciaDe(p)) return p;

  const configurado = buscarParametro(p, configurados);
  if (configurado) return completarReferencia(p, configurado);

  if (analisis && referenciaDe(analisis) &&
      unidadesCompatibles(p.unidad, analisis.unidad)) {
    return completarReferencia(p, analisis);
  }

  // No atribuir al resultado general el intervalo de
  // un parámetro diferente.
  const referencias = configurados
    .filter(c => c.activo !== false)
    .map(c => {
      const ref = referenciaDe(c);
      const nombre = primero(c.nombre, c.nombreParametro);
      if (!ref || !nombre) return "";
      return `${nombre}: ${ref}${tieneValor(c.unidad) ? ` ${c.unidad}` : ""}`;
    })
    .filter(Boolean);

  return {
    ...p,
    rangoReferencia: referencias.length
      ? referencias.join("; ")
      : "No registrada",
  };
}

export async function obtenerLaboratorioInforme(laboratorioId) {
  const id = texto(laboratorioId);
  if (!id) return null;
  return leerDocumento("laboratorios", id, id);
}

export async function listarInformesFinalizados(laboratorioId) {
  const idLab = texto(laboratorioId);
  if (!idLab) throw new Error("No se identificó el laboratorio.");

  const snap = await getDocs(
    query(collection(db, "resultados"), where("laboratorioId", "==", idLab))
  );
  const resultados = snap.docs
    .map(d => ({ ...d.data(), id: d.id }))
    .filter(finalizado);

  if (!resultados.length) return [];

  let catalogo = [];
  try {
    catalogo = await leerCatalogo(idLab);
  } catch (e) {
    console.warn("No se pudo leer el catálogo:", e?.message);
  }

  const cache = new Map();
  const cargarParametros = analisis => {
    if (!analisis?.id) return Promise.resolve([]);
    if (!cache.has(analisis.id)) {
      cache.set(analisis.id, parametrosConfigurados(analisis, idLab));
    }
    return cache.get(analisis.id);
  };

  const completos = await Promise.all(resultados.map(async resultado => {
    let analisis = buscarAnalisis(resultado, catalogo);
    const analisisId = primero(
      resultado.analisisId, resultado.idAnalisis,
      resultado.analisis?.analisisId, resultado.analisis?.id
    );

    if (!analisis && analisisId) {
      try {
        analisis = await leerDocumento("analisis", analisisId, idLab);
      } catch (e) {
        console.warn("No se pudo leer el análisis:", e?.message);
      }
    }
    if (analisis && texto(analisis.laboratorioId) !== idLab) {
      analisis = null;
    }

    const analisisNombre = primero(
      resultado.analisisNombre, resultado.nombreAnalisis,
      resultado.analisis?.nombre, analisis?.nombre, analisis?.nombreAnalisis
    ) || "Análisis no identificado";

    const [configurados, valores] = await Promise.all([
      cargarParametros(analisis),
      valoresDelResultado(resultado),
    ]);

    const parametros = valores.length
      ? valores.map(p => completarReferencia(p, buscarParametro(p, configurados)))
      : [resultadoGeneral({ ...resultado, analisisNombre }, analisis, configurados)];

    return { ...resultado, analisisNombre, parametros };
  }));

  const grupos = new Map();
  completos.forEach(r => {
    const ordenId = texto(r.ordenId);
    if (!ordenId) return;
    if (!grupos.has(ordenId)) grupos.set(ordenId, []);
    grupos.get(ordenId).push(r);
  });

  const informes = await Promise.all(
    [...grupos.entries()].map(async ([ordenId, lista]) => {
      const primeroResultado = lista[0];
      const [paciente, orden] = await Promise.all([
        leerDocumento("pacientes", primeroResultado.pacienteId, idLab),
        leerDocumento("ordenes", ordenId, idLab),
      ]);

      return {
        ordenId,
        pacienteId: texto(primeroResultado.pacienteId),
        paciente,
        orden,
        resultados: lista,
        fechaValidacion: Math.max(
          0, ...lista.map(r => fechaMS(r.fechaValidacion))
        ),
      };
    })
  );

  return informes.sort((a, b) => b.fechaValidacion - a.fechaValidacion);
}