import React, { useEffect, useMemo, useState } from "react";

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
} from "react-native";

import { router } from "expo-router";
import { onAuthStateChanged } from "firebase/auth";

import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  where,
} from "firebase/firestore";

import * as Print from "expo-print";
import * as Sharing from "expo-sharing";

import { auth, db } from "../firebase/firebase";

// =====================================================
// TIPOS
// =====================================================

type Registro = Record<string, any> & {
  id: string;
};

type Paciente = {
  id: string;
  nombre: string;
  ci: string;
  edad: string;
  sexo: string;
  correo: string;
};

type Laboratorio = {
  nombre: string;
  direccion: string;
  telefono: string;
  correo: string;
  logo: string;
};

type Parametro = {
  id: string;
  nombre: string;
  valor: string;
  unidad: string;
  rango: string;
  observacion: string;
};

type DetalleResultado = {
  resultado: Registro;
  analisis: Registro | null;
  parametros: Parametro[];
  validador: string;
};

type ModalActual =
  | { tipo: "resultado"; registro: Registro }
  | { tipo: "venta"; registro: Registro }
  | null;

type ItemVenta = {
  nombre: string;
  cantidad: number;
  precio: number;
  subtotal: number;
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
    const resultado = texto(valor);

    if (resultado !== "") {
      return resultado;
    }
  }

  return "";
}

function normalizar(valor: unknown): string {
  return texto(valor)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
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
  return escapar(primero(valor, "No registrado"));
}

function numero(valor: unknown): number {
  const contenido = texto(valor).replace(",", ".");
  const resultado = Number(contenido);

  return Number.isFinite(resultado) ? resultado : 0;
}

function moneda(valor: unknown): string {
  return `Bs ${numero(valor).toLocaleString("es-BO", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function fechaObjeto(valor: any): Date | null {
  if (!valor) return null;

  try {
    let fecha: Date;

    if (typeof valor.toDate === "function") {
      fecha = valor.toDate();
    } else if (typeof valor.seconds === "number") {
      fecha = new Date(valor.seconds * 1000);
    } else {
      fecha = new Date(valor);
    }

    return Number.isNaN(fecha.getTime()) ? null : fecha;
  } catch {
    return null;
  }
}

function fechaTexto(valor: any): string {
  const fecha = fechaObjeto(valor);

  if (fecha) {
    return fecha.toLocaleString("es-BO");
  }

  return texto(valor) || "No registrada";
}

function fechaCorta(valor: any): string {
  const fecha = fechaObjeto(valor);

  if (fecha) {
    return fecha.toLocaleDateString("es-BO");
  }

  return texto(valor) || "No registrada";
}

function mostrarError(titulo: string, mensaje: string): void {
  if (
    Platform.OS === "web" &&
    typeof window !== "undefined"
  ) {
    window.alert(`${titulo}\n\n${mensaje}`);
  } else {
    Alert.alert(titulo, mensaje);
  }
}

// =====================================================
// PACIENTE
// =====================================================

function nombrePaciente(datos: any): string {
  const completo = primero(
    datos?.nombreCompleto,
    datos?.nombrePaciente
  );

  if (completo) return completo;

  return (
    [
      primero(datos?.nombres, datos?.nombre),
      primero(datos?.apellidos, datos?.apellido),
    ]
      .filter(Boolean)
      .join(" ") || "Paciente sin nombre"
  );
}

function edadPaciente(datos: any): string {
  const edad = primero(datos?.edad, datos?.edadAnios);

  if (edad) {
    return edad.toLowerCase().includes("año")
      ? edad
      : `${edad} años`;
  }

  const nacimiento = fechaObjeto(datos?.fechaNacimiento);

  if (!nacimiento) return "No registrada";

  const hoy = new Date();

  let anios = hoy.getFullYear() - nacimiento.getFullYear();

  if (
    hoy.getMonth() < nacimiento.getMonth() ||
    (hoy.getMonth() === nacimiento.getMonth() &&
      hoy.getDate() < nacimiento.getDate())
  ) {
    anios--;
  }

  return anios >= 0 ? `${anios} años` : "No registrada";
}

// =====================================================
// ANÁLISIS
// =====================================================

function nombreAnalisis(datos: any): string {
  return primero(
    datos?.analisisNombre,
    datos?.nombreAnalisis,
    datos?.nombre,
    datos?.tipoAnalisis,
    "Análisis clínico"
  );
}

function estadoResultado(datos: any): string {
  if (datos?.validado === true) return "validado";

  return primero(
    datos?.estado,
    datos?.estadoResultado,
    "pendiente"
  );
}

function estaValidado(datos: any): boolean {
  return (
    datos?.validado === true ||
    [
      "validado",
      "finalizado",
      "completado",
      "entregado",
    ].includes(normalizar(estadoResultado(datos)))
  );
}

function fechaResultado(datos: any): any {
  return (
    datos?.fechaValidacion ??
    datos?.fechaResultado ??
    datos?.fechaRegistro ??
    datos?.createdAt ??
    datos?.fecha
  );
}

function fechaVenta(datos: any): any {
  return (
    datos?.fechaVenta ??
    datos?.fechaRegistro ??
    datos?.fechaCreacion ??
    datos?.createdAt ??
    datos?.fecha
  );
}

// =====================================================
// FIRESTORE
// =====================================================

async function consultarColeccion(
  nombre: string,
  laboratorioId: string
): Promise<Registro[]> {
  const consulta = query(
    collection(db, nombre),
    where("laboratorioId", "==", laboratorioId)
  );

  const snapshot = await getDocs(consulta);

  return snapshot.docs.map((documento) => ({
    ...documento.data(),
    id: documento.id,
  }));
}

async function leerDocumento(
  nombre: string,
  id: string
): Promise<Registro | null> {
  if (!id) return null;

  try {
    const snapshot = await getDoc(doc(db, nombre, id));

    if (!snapshot.exists()) return null;

    return {
      ...snapshot.data(),
      id: snapshot.id,
    };
  } catch (error) {
    console.warn(`Error consultando ${nombre}:`, error);
    return null;
  }
}

function ordenarRegistros(registros: Registro[]): Registro[] {
  return [...registros].sort((a, b) => {
    const fechaA =
      fechaObjeto(fechaResultado(a))?.getTime() ?? 0;

    const fechaB =
      fechaObjeto(fechaResultado(b))?.getTime() ?? 0;

    return fechaB - fechaA;
  });
}

function pertenecePaciente(
  registro: Registro,
  pacienteId: string
): boolean {
  return (
    primero(registro.pacienteId, registro.idPaciente) ===
    pacienteId
  );
}

// =====================================================
// VALORES DE REFERENCIA
// =====================================================

function presente(valor: any): boolean {
  return (
    valor !== null &&
    valor !== undefined &&
    valor !== ""
  );
}

function campo(objeto: any, nombres: string[]): any {
  if (!objeto || typeof objeto !== "object") {
    return undefined;
  }

  for (const nombre of nombres) {
    if (presente(objeto[nombre])) {
      return objeto[nombre];
    }
  }

  return undefined;
}

function interpretarReferencia(
  referencia: any,
  profundidad = 0
): string {
  if (
    referencia === null ||
    referencia === undefined ||
    profundidad > 5
  ) {
    return "";
  }

  if (
    typeof referencia === "string" ||
    typeof referencia === "number"
  ) {
    const valor = texto(referencia);

    return valor === "-" ? "" : valor;
  }

  if (
    typeof referencia !== "object" ||
    Array.isArray(referencia)
  ) {
    return "";
  }

  const tipo = normalizar(referencia.tipo);

  const textoReferencia = primero(
    referencia.textoReferencia,
    referencia.referenciaTexto,
    referencia.resultadoEsperado,
    referencia.valorNormal,
    referencia.descripcion,
    referencia.texto
  );

  if (
    tipo === "texto" ||
    tipo === "cualitativo" ||
    tipo === "cualitativa"
  ) {
    if (textoReferencia) {
      return textoReferencia;
    }
  }

  const minimo = campo(referencia, [
    "minimo",
    "mínimo",
    "valorMinimo",
    "limiteInferior",
    "min",
    "desde",
  ]);

  const maximo = campo(referencia, [
    "maximo",
    "máximo",
    "valorMaximo",
    "limiteSuperior",
    "max",
    "hasta",
  ]);

  if (presente(minimo) && presente(maximo)) {
    return `${texto(minimo)} - ${texto(maximo)}`;
  }

  if (presente(minimo)) {
    return `Desde ${texto(minimo)}`;
  }

  if (presente(maximo)) {
    return `Hasta ${texto(maximo)}`;
  }

  if (textoReferencia) {
    return textoReferencia;
  }

  const anidados = [
    "rangoReferencia",
    "rangosReferencia",
    "valoresReferencia",
    "referencia",
    "rango",
  ];

  for (const nombre of anidados) {
    const resultado = interpretarReferencia(
      referencia[nombre],
      profundidad + 1
    );

    if (resultado) return resultado;
  }

  return "";
}

function obtenerRango(datos: any): string {
  if (!datos || typeof datos !== "object") {
    return "-";
  }

  const campos = [
    "rangoReferencia",
    "rango_referencia",
    "rangoDeReferencia",
    "rangosReferencia",
    "valoresReferencia",
    "rangoNormal",
    "referencia",
    "rango",
    "intervaloReferencia",
    "valorReferencia",
  ];

  for (const nombre of campos) {
    const resultado = interpretarReferencia(datos[nombre]);

    if (resultado) return resultado;
  }

  return interpretarReferencia(datos) || "-";
}

function obtenerUnidad(datos: any): string {
  return primero(
    datos?.unidadMedida,
    datos?.unidad,
    datos?.unidades,
    "-"
  );
}

// =====================================================
// RESULTADOS DE PARÁMETROS
// =====================================================

function obtenerValor(datos: any): string {
  return primero(
    datos?.valorResultado,
    datos?.valorRegistrado,
    datos?.resultado,
    datos?.valor,
    datos?.medicion,
    datos?.valorObtenido,
    datos?.resultadoFinal
  );
}

function obtenerNombreParametro(
  datos: any,
  alternativo = ""
): string {
  return primero(
    datos?.nombreParametro,
    datos?.parametroNombre,
    datos?.nombre,
    datos?.parametro,
    datos?.analito,
    datos?._clave,
    alternativo,
    "Parámetro clínico"
  );
}

function convertirParametro(
  datos: any,
  alternativo = ""
): Parametro {
  const registro =
    datos && typeof datos === "object"
      ? datos
      : { valor: datos };

  return {
    id: primero(
      registro.parametroId,
      registro.idParametro,
      registro.codigoParametro,
      registro._clave,
      registro.id,
      alternativo
    ),

    nombre: obtenerNombreParametro(registro, alternativo),

    valor: obtenerValor(registro),

    unidad: obtenerUnidad(registro),

    rango: obtenerRango(registro),

    observacion: primero(
      registro.observacion,
      registro.observaciones
    ),
  };
}

function listaParametros(contenido: any): any[] {
  if (Array.isArray(contenido)) {
    return contenido;
  }

  if (
    contenido &&
    typeof contenido === "object"
  ) {
    return Object.entries(contenido).map(([clave, valor]) => {
      if (
        valor &&
        typeof valor === "object"
      ) {
        return {
          ...valor,
          _clave: clave,
        };
      }

      return {
        _clave: clave,
        nombre: clave,
        valor,
      };
    });
  }

  return [];
}

function extraerParametros(registro: any): Parametro[] {
  if (!registro) return [];

  const campos = [
    "parametros",
    "valores",
    "resultadosParametros",
    "valoresParametros",
    "parametrosResultados",
    "parametrosConfigurados",
    "detalleResultados",
    "detalleParametros",
    "mediciones",
    "analitos",
  ];

  const encontrados: Parametro[] = [];

  for (const nombre of campos) {
    const elementos = listaParametros(registro[nombre]);

    elementos.forEach((elemento, indice) => {
      encontrados.push(
        convertirParametro(
          elemento,
          `Parámetro ${indice + 1}`
        )
      );
    });
  }

  return encontrados;
}

// =====================================================
// COMBINAR PARÁMETROS Y RESULTADOS
// =====================================================

function tieneDato(valor: string): boolean {
  const contenido = normalizar(valor);

  return (
    contenido !== "" &&
    contenido !== "-" &&
    contenido !== "no registrado" &&
    contenido !== "no registrada" &&
    contenido !== "sin resultado registrado"
  );
}

function coincidenParametros(
  a: Parametro,
  b: Parametro
): boolean {
  const idA = normalizar(a.id);
  const idB = normalizar(b.id);

  const nombreA = normalizar(a.nombre);
  const nombreB = normalizar(b.nombre);

  return (
    (idA !== "" && idB !== "" && idA === idB) ||
    (nombreA !== "" &&
      nombreB !== "" &&
      nombreA === nombreB)
  );
}

function combinarParametros(
  configurados: Parametro[],
  registrados: Parametro[]
): Parametro[] {
  const parametros: Parametro[] = [];

  // Primero se agregan los parámetros configurados.
  // Sus valores de referencia no se pierden.

  for (const parametro of configurados) {
    const existente = parametros.find((item) =>
      coincidenParametros(item, parametro)
    );

    if (!existente) {
      parametros.push({ ...parametro });
      continue;
    }

    if (
      !tieneDato(existente.rango) &&
      tieneDato(parametro.rango)
    ) {
      existente.rango = parametro.rango;
    }

    if (
      !tieneDato(existente.unidad) &&
      tieneDato(parametro.unidad)
    ) {
      existente.unidad = parametro.unidad;
    }

    if (
      !tieneDato(existente.valor) &&
      tieneDato(parametro.valor)
    ) {
      existente.valor = parametro.valor;
    }
  }

  // Después se incorporan los resultados reales
  // registrados por el bioquímico.

  for (const parametro of registrados) {
    const existente = parametros.find((item) =>
      coincidenParametros(item, parametro)
    );

    if (!existente) {
      parametros.push({ ...parametro });
      continue;
    }

    if (tieneDato(parametro.valor)) {
      existente.valor = parametro.valor;
    }

    if (
      tieneDato(parametro.unidad) &&
      !tieneDato(existente.unidad)
    ) {
      existente.unidad = parametro.unidad;
    }

    if (
      tieneDato(parametro.rango) &&
      !tieneDato(existente.rango)
    ) {
      existente.rango = parametro.rango;
    }

    if (parametro.observacion) {
      existente.observacion = parametro.observacion;
    }
  }

  return parametros.map((parametro) => ({
    ...parametro,

    valor: tieneDato(parametro.valor)
      ? parametro.valor
      : "Sin resultado registrado",

    rango: tieneDato(parametro.rango)
      ? parametro.rango
      : "-",

    unidad: tieneDato(parametro.unidad)
      ? parametro.unidad
      : "-",
  }));
}

// =====================================================
// CONSULTAR PARÁMETROS CONFIGURADOS
// =====================================================

async function obtenerParametrosConfigurados(
  analisisId: string,
  analisis: Registro | null
): Promise<Parametro[]> {
  const configurados = extraerParametros(analisis);

  if (!analisisId) {
    return configurados;
  }

  // También consultar la subcolección del análisis.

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
          convertirParametro({
            ...datos,
            _clave: documento.id,
          })
        );
      }
    });
  } catch (error) {
    console.warn(
      "No se pudo consultar la subcolección de parámetros:",
      error
    );
  }

  return combinarParametros(configurados, []);
}

// =====================================================
// CONSULTAR VALORES DEL RESULTADO
// =====================================================

async function obtenerValoresResultado(
  resultadoId: string
): Promise<Parametro[]> {
  if (!resultadoId) return [];

  try {
    const snapshot = await getDocs(
      collection(
        db,
        "resultados",
        resultadoId,
        "valores"
      )
    );

    return snapshot.docs.map((documento) =>
      convertirParametro({
        ...documento.data(),
        _clave: documento.id,
      })
    );
  } catch (error) {
    console.warn(
      "No se pudieron consultar los valores:",
      error
    );

    return [];
  }
}

// =====================================================
// NOTAS DE VENTA
// =====================================================

function obtenerItemsVenta(venta: Registro): ItemVenta[] {
  const opciones = [
    venta.detalles,
    venta.items,
    venta.analisisVendidos,
    venta.detalleVenta,
    venta.analisis,
  ];

  const origen = opciones.find(
    (item) => Array.isArray(item) && item.length > 0
  );

  if (!origen) {
    const total = numero(
      venta.total ?? venta.montoTotal
    );

    return [
      {
        nombre: nombreAnalisis(venta),
        cantidad: 1,
        precio: total,
        subtotal: total,
      },
    ];
  }

  return origen.map((item: any) => {
    const cantidad = Math.max(
      1,
      numero(item?.cantidad ?? 1)
    );

    const precio = numero(
      item?.precioUnitario ?? item?.precio
    );

    return {
      nombre:
        typeof item === "string"
          ? item
          : nombreAnalisis(item),

      cantidad,

      precio,

      subtotal: numero(
        item?.subtotal ?? precio * cantidad
      ),
    };
  });
}

function totalVenta(venta: Registro): number {
  if (
    venta.total !== null &&
    venta.total !== undefined
  ) {
    return numero(venta.total);
  }

  if (
    venta.montoTotal !== null &&
    venta.montoTotal !== undefined
  ) {
    return numero(venta.montoTotal);
  }

  return obtenerItemsVenta(venta).reduce(
    (total, item) => total + item.subtotal,
    0
  );
}

// =====================================================
// LABORATORIO
// =====================================================

async function obtenerLaboratorio(
  laboratorioId: string
): Promise<Laboratorio> {
  const inicial: Laboratorio = {
    nombre: "LABORATORIO CLÍNICO",
    direccion: "",
    telefono: "",
    correo: "",
    logo: "",
  };

  const datos = await leerDocumento(
    "laboratorios",
    laboratorioId
  );

  if (!datos) return inicial;

  return {
    nombre: primero(
      datos.nombreVisible,
      datos.nombre,
      datos.nombreLaboratorio,
      inicial.nombre
    ),

    direccion: primero(
      datos.direccion,
      datos.ciudad
    ),

    telefono: primero(
      datos.telefono,
      datos.celular
    ),

    correo: primero(
      datos.email,
      datos.correo,
      datos.correoElectronico
    ),

    logo: primero(
      datos.logoUrl,
      datos.imagenURL,
      datos.logo
    ),
  };
}

// =====================================================
// ESTILOS DEL PDF
// =====================================================

const estilosPDF = `
@page {
  size: A4;
  margin: 0;
}

* {
  box-sizing: border-box;
}

html, body {
  margin: 0;
  padding: 0;
}

body {
  font-family: Arial, Helvetica, sans-serif;
  color: #334155;
  background: #ffffff;
  font-size: 10px;
  -webkit-print-color-adjust: exact;
  print-color-adjust: exact;
}

.pagina {
  width: 210mm;
  min-height: 297mm;
  padding: 14mm 15mm 19mm;
  position: relative;
}

.barra-superior {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: 5mm;
  background: #2563eb;
}

.encabezado-pdf {
  display: flex;
  align-items: center;
  gap: 9mm;
  background: #f5f7fa;
  border: 1px solid #dce5f0;
  padding: 4mm 8mm;
  min-height: 35mm;
  margin-bottom: 4mm;
}

.logo-pdf {
  width: 24mm;
  height: 28mm;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
}

.logo-pdf img {
  max-width: 100%;
  max-height: 100%;
  object-fit: contain;
}

.nombre-laboratorio {
  color: #2563eb;
  font-size: 15px;
  font-weight: bold;
  margin-bottom: 2mm;
}

.datos-laboratorio {
  font-size: 8px;
  line-height: 1.5;
  color: #475569;
}

.titulo-pdf {
  background: #2563eb;
  color: white;
  text-align: center;
  font-size: 12px;
  font-weight: bold;
  padding: 4mm;
  border-radius: 2mm;
  margin-bottom: 6mm;
}

.tabla-pdf {
  width: 100%;
  border-collapse: collapse;
  table-layout: fixed;
}

.tabla-pdf th,
.tabla-pdf td {
  border: 1px solid #dbe5f1;
  padding: 3mm;
  font-size: 9px;
  text-align: left;
  overflow-wrap: anywhere;
}

.tabla-pdf th {
  background: #eef1f7;
  font-weight: bold;
}

.seccion-pdf {
  background: #eaf2f8;
  color: #2563eb;
  border-left: 3mm solid #2563eb;
  padding: 3mm 4mm;
  margin-top: 7mm;
  margin-bottom: 4mm;
  font-size: 10px;
  font-weight: bold;
}

.titulo-resultados {
  margin-top: 8mm;
  color: #2563eb;
  font-size: 13px;
  font-weight: bold;
  padding-bottom: 3mm;
  border-bottom: 1px solid #2563eb;
}

.nombre-analisis {
  color: #19385f;
  font-size: 11px;
  font-weight: bold;
  margin-top: 8mm;
  margin-bottom: 5mm;
}

.tabla-parametros {
  width: 100%;
  border-collapse: collapse;
  table-layout: fixed;
}

.tabla-parametros th {
  color: #19385f;
  text-align: left;
  font-size: 9px;
  padding: 3mm 2mm;
  border-bottom: 1px solid #cbd5e1;
}

.tabla-parametros td {
  font-size: 9px;
  padding: 4mm 2mm;
  vertical-align: middle;
  overflow-wrap: anywhere;
}

.tabla-parametros tr {
  break-inside: avoid;
}

.parametro-nombre {
  font-weight: bold;
}

.parametro-valor {
  text-align: center;
  font-weight: bold;
}

.parametro-referencia {
  text-align: center;
}

.observaciones {
  margin-top: 7mm;
  font-size: 9px;
  line-height: 1.5;
}

.observaciones-titulo {
  color: #19385f;
  font-weight: bold;
  margin-bottom: 2mm;
}

.validacion {
  margin-top: 9mm;
  padding-top: 3mm;
  border-top: 1px solid #dbe5f1;
  display: flex;
  justify-content: space-between;
  gap: 5mm;
  color: #64748b;
  font-size: 8px;
}

.pie-pdf {
  margin-top: 15mm;
  padding-top: 3mm;
  border-top: 1px solid #dbe5f1;
  display: flex;
  justify-content: space-between;
  font-size: 7px;
  color: #64748b;
}

.pie-final {
  margin-top: 2mm;
  text-align: center;
  font-size: 6px;
  color: #64748b;
}

@media print {
  .encabezado-pdf,
  .titulo-pdf,
  .seccion-pdf,
  .validacion {
    break-inside: avoid;
  }
}
`;

// =====================================================
// VALOR CON UNIDAD
// =====================================================

function referenciaConUnidad(parametro: Parametro): string {
  const rango = parametro.rango || "-";
  const unidad = parametro.unidad || "-";

  if (!tieneDato(rango)) {
    return "-";
  }

  if (!tieneDato(unidad)) {
    return rango;
  }

  if (
    normalizar(rango).includes(normalizar(unidad))
  ) {
    return rango;
  }

  return `${rango} ${unidad}`;
}

// =====================================================
// PDF DE RESULTADOS CLÍNICOS
// =====================================================

function construirPDFResultado(
  paciente: Paciente,
  detalle: DetalleResultado,
  laboratorio: Laboratorio
): string {
  const resultado = detalle.resultado;

  const nombre = nombreAnalisis(
    detalle.analisis || resultado
  );

  const parametros = detalle.parametros;

  const filas = parametros
    .map(
      (parametro) => `
        <tr>
          <td class="parametro-nombre">
            ${mostrar(parametro.nombre).toUpperCase()}
          </td>

          <td class="parametro-valor">
            ${mostrar(parametro.valor)}
          </td>

          <td class="parametro-referencia">
            ${mostrar(referenciaConUnidad(parametro))}
          </td>
        </tr>
      `
    )
    .join("");

  const observaciones = [
    primero(
      resultado.observaciones,
      resultado.observacion
    ),

    ...parametros
      .filter((parametro) => parametro.observacion)
      .map(
        (parametro) =>
          `${parametro.nombre}: ${parametro.observacion}`
      ),
  ].filter(Boolean);

  const logo = laboratorio.logo
    ? `<img src="${escapar(laboratorio.logo)}" alt="Logo">`
    : "";

  return `
<!DOCTYPE html>
<html lang="es">

<head>
  <meta charset="UTF-8">
  <title>Informe de resultados clínicos</title>
  <style>${estilosPDF}</style>
</head>

<body>
  <main class="pagina">

    <div class="barra-superior"></div>

    <header class="encabezado-pdf">

      <div class="logo-pdf">
        ${logo}
      </div>

      <div>
        <div class="nombre-laboratorio">
          ${mostrar(laboratorio.nombre).toUpperCase()}
        </div>

        <div class="datos-laboratorio">
          ${mostrar(laboratorio.direccion)}
          <br>
          Tel.: ${mostrar(laboratorio.telefono)}
          <br>
          ${mostrar(laboratorio.correo)}
        </div>
      </div>

    </header>

    <div class="titulo-pdf">
      INFORME DE RESULTADOS CLÍNICOS
    </div>

    <table class="tabla-pdf">

      <colgroup>
        <col style="width:13%">
        <col style="width:40%">
        <col style="width:13%">
        <col style="width:34%">
      </colgroup>

      <tr>
        <th>PACIENTE</th>
        <td>${mostrar(paciente.nombre)}</td>

        <th>EDAD</th>
        <td>${mostrar(paciente.edad)}</td>
      </tr>

      <tr>
        <th>CI</th>
        <td>${mostrar(paciente.ci)}</td>

        <th>SEXO</th>
        <td>${mostrar(paciente.sexo)}</td>
      </tr>

      <tr>
        <th>CORREO</th>
        <td>${mostrar(paciente.correo)}</td>

        <th>FECHA</th>
        <td>${escapar(fechaCorta(fechaResultado(resultado)))}</td>
      </tr>

    </table>

    <div class="seccion-pdf">
      INFORMACIÓN DE LA ORDEN
    </div>

    <table class="tabla-pdf">

      <colgroup>
        <col style="width:19%">
        <col style="width:31%">
        <col style="width:19%">
        <col style="width:31%">
      </colgroup>

      <tr>
        <th>REGISTRO</th>

        <td>
          ${escapar(
            fechaTexto(
              resultado.fechaRegistro ??
              resultado.fecha
            )
          )}
        </td>

        <th>VALIDACIÓN</th>

        <td>
          ${escapar(
            fechaTexto(resultado.fechaValidacion)
          )}
        </td>
      </tr>

      <tr>
        <th>ESTADO</th>
        <td>${mostrar(estadoResultado(resultado))}</td>

        <th>ANÁLISIS</th>
        <td>1</td>
      </tr>

    </table>

    <div class="titulo-resultados">
      RESULTADOS DE LABORATORIO
    </div>

    <div class="nombre-analisis">
      ${mostrar(nombre).toUpperCase()}
    </div>

    <table class="tabla-parametros">

      <colgroup>
        <col style="width:40%">
        <col style="width:24%">
        <col style="width:36%">
      </colgroup>

      <thead>
        <tr>
          <th>PARÁMETROS</th>

          <th style="text-align:center">
            RESULTADOS
          </th>

          <th style="text-align:center">
            VALORES DE REFERENCIA
          </th>
        </tr>
      </thead>

      <tbody>
        ${filas}
      </tbody>

    </table>

    ${
      observaciones.length > 0
        ? `
          <div class="observaciones">

            <div class="observaciones-titulo">
              Observaciones:
            </div>

            ${observaciones
              .map(
                (observacion) => `
                  <div>${mostrar(observacion)}</div>
                `
              )
              .join("")}

          </div>
        `
        : ""
    }

    <div class="validacion">

      <span>
        Validado por: ${mostrar(detalle.validador)}
      </span>

      <span>
        Fecha: ${escapar(
          fechaTexto(resultado.fechaValidacion)
        )}
      </span>

    </div>

    <footer class="pie-pdf">
      <span>${mostrar(laboratorio.nombre)}</span>
      <span>Impreso: ${escapar(fechaTexto(new Date()))}</span>
    </footer>

    <div class="pie-final">
      Documento generado con la información registrada en el sistema.
    </div>

  </main>
</body>
</html>
`;
}

// =====================================================
// PDF DE NOTA DE VENTA
// =====================================================

function construirPDFVenta(
  paciente: Paciente,
  venta: Registro,
  laboratorio: Laboratorio
): string {
  const items = obtenerItemsVenta(venta);

  const filas = items
    .map(
      (item) => `
        <tr>
          <td>${mostrar(item.nombre)}</td>
          <td>${item.cantidad}</td>
          <td>${moneda(item.precio)}</td>
          <td>${moneda(item.subtotal)}</td>
        </tr>
      `
    )
    .join("");

  return `
<!DOCTYPE html>
<html lang="es">

<head>
  <meta charset="UTF-8">
  <title>Nota de venta</title>
  <style>${estilosPDF}</style>
</head>

<body>
  <main class="pagina">

    <div class="barra-superior"></div>

    <header class="encabezado-pdf">

      <div class="logo-pdf">
        ${
          laboratorio.logo
            ? `<img src="${escapar(laboratorio.logo)}" alt="Logo">`
            : ""
        }
      </div>

      <div>
        <div class="nombre-laboratorio">
          ${mostrar(laboratorio.nombre).toUpperCase()}
        </div>

        <div class="datos-laboratorio">
          ${mostrar(laboratorio.direccion)}
          <br>
          Tel.: ${mostrar(laboratorio.telefono)}
          <br>
          ${mostrar(laboratorio.correo)}
        </div>
      </div>

    </header>

    <div class="titulo-pdf">
      NOTA DE VENTA
    </div>

    <table class="tabla-pdf">

      <tr>
        <th>PACIENTE</th>
        <td>${mostrar(paciente.nombre)}</td>

        <th>FECHA</th>
        <td>${escapar(fechaTexto(fechaVenta(venta)))}</td>
      </tr>

      <tr>
        <th>CI</th>
        <td>${mostrar(paciente.ci)}</td>

        <th>ESTADO</th>
        <td>${mostrar(venta.estado)}</td>
      </tr>

    </table>

    <div class="seccion-pdf">
      INFORMACIÓN DE LA VENTA
    </div>

    <table class="tabla-pdf">
      <tr>
        <th>MÉTODO DE PAGO</th>
        <td>${mostrar(venta.metodoPago)}</td>
      </tr>

      <tr>
        <th>ESTADO</th>
        <td>${mostrar(venta.estado)}</td>
      </tr>

      <tr>
        <th>FECHA</th>
        <td>${escapar(fechaTexto(fechaVenta(venta)))}</td>
      </tr>
    </table>

    <div class="seccion-pdf">
      DETALLE DE ANÁLISIS
    </div>

    <table class="tabla-pdf">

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

    <div class="observaciones">
      <strong>
        TOTAL: ${moneda(totalVenta(venta))}
      </strong>
    </div>

  </main>
</body>
</html>
`;
}

// =====================================================
// IMPRESIÓN
// =====================================================

async function imprimirDocumento(
  html: string,
  titulo: string,
  ventana: Window | null
): Promise<void> {
  if (Platform.OS === "web") {
    if (!ventana) {
      throw new Error("No se pudo abrir el PDF.");
    }

    ventana.document.open();
    ventana.document.write(html);
    ventana.document.close();

    const imagenes = Array.from(ventana.document.images);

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

    ventana.focus();
    ventana.print();

    return;
  }

  const archivo = await Print.printToFileAsync({ html });

  const disponible = await Sharing.isAvailableAsync();

  if (!disponible) {
    throw new Error(
      "El dispositivo no permite compartir PDF."
    );
  }

  await Sharing.shareAsync(archivo.uri, {
    mimeType: "application/pdf",
    dialogTitle: titulo,
  });
}

// =====================================================
// BOTÓN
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
          secundario && styles.botonTextoSecundario,
        ]}
      >
        {titulo}
      </Text>
    </Pressable>
  );
}

// =====================================================
// COMPONENTE PRINCIPAL
// =====================================================

export default function ResultadosNotasVenta() {
  const [laboratorioId, setLaboratorioId] = useState("");

  const [laboratorio, setLaboratorio] =
    useState<Laboratorio | null>(null);

  const [pacientes, setPacientes] = useState<Paciente[]>([]);

  const [
    pacienteSeleccionado,
    setPacienteSeleccionado,
  ] = useState<Paciente | null>(null);

  const [resultados, setResultados] = useState<Registro[]>([]);
  const [ventas, setVentas] = useState<Registro[]>([]);

  const [busqueda, setBusqueda] = useState("");

  const [modal, setModal] = useState<ModalActual>(null);

  const [detalleResultado, setDetalleResultado] =
    useState<DetalleResultado | null>(null);

  const [cargando, setCargando] = useState(true);

  const [cargandoPaciente, setCargandoPaciente] =
    useState(false);

  const [cargandoModal, setCargandoModal] = useState(false);

  const [generandoPDF, setGenerandoPDF] = useState(false);

  const [error, setError] = useState("");

  // ===================================================
  // AUTENTICACIÓN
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

          const usuarioDoc = await getDoc(
            doc(db, "usuarios", usuarioFirebase.uid)
          );

          if (!usuarioDoc.exists()) {
            throw new Error(
              "No se encontró tu usuario."
            );
          }

          const id = texto(
            usuarioDoc.data().laboratorioId
          );

          if (!id) {
            throw new Error(
              "No tienes laboratorio asignado."
            );
          }

          const [listaPacientes, datosLaboratorio] =
            await Promise.all([
              consultarColeccion("pacientes", id),
              obtenerLaboratorio(id),
            ]);

          const pacientesFinales: Paciente[] =
            listaPacientes.map((registro) => ({
              id: registro.id,

              nombre: nombrePaciente(registro),

              ci: primero(
                registro.ci,
                registro.carnetIdentidad
              ),

              edad: edadPaciente(registro),

              sexo: primero(
                registro.sexo,
                "No registrado"
              ),

              correo: primero(
                registro.correo,
                registro.email,
                registro.correoElectronico
              ),
            }));

          pacientesFinales.sort((a, b) =>
            a.nombre.localeCompare(b.nombre, "es")
          );

          if (!activo) return;

          setLaboratorioId(id);
          setLaboratorio(datosLaboratorio);
          setPacientes(pacientesFinales);
          setError("");
        } catch (e) {
          if (activo) {
            setError(
              e instanceof Error
                ? e.message
                : "No se pudieron cargar los pacientes."
            );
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
    const buscar = normalizar(busqueda);

    if (!buscar) return pacientes;

    return pacientes.filter((paciente) =>
      normalizar(
        `${paciente.nombre} ${paciente.ci}`
      ).includes(buscar)
    );
  }, [pacientes, busqueda]);

  // ===================================================
  // SELECCIONAR PACIENTE
  // ===================================================

  async function seleccionarPaciente(paciente: Paciente) {
    setPacienteSeleccionado(paciente);
    setCargandoPaciente(true);

    setResultados([]);
    setVentas([]);

    try {
      const [listaResultados, listaVentas] =
        await Promise.all([
          consultarColeccion(
            "resultados",
            laboratorioId
          ),

          consultarColeccion(
            "ventas",
            laboratorioId
          ),
        ]);

      setResultados(
        ordenarRegistros(
          listaResultados.filter((registro) =>
            pertenecePaciente(registro, paciente.id)
          )
        )
      );

      setVentas(
        ordenarRegistros(
          listaVentas.filter((registro) =>
            pertenecePaciente(registro, paciente.id)
          )
        )
      );
    } catch (e) {
      mostrarError(
        "Error",
        e instanceof Error
          ? e.message
          : "No se pudieron cargar los registros."
      );
    } finally {
      setCargandoPaciente(false);
    }
  }

  // ===================================================
  // CONSULTAR RESULTADO COMPLETO
  // ===================================================

  async function consultarDetalleResultado(
    resultado: Registro
  ): Promise<DetalleResultado> {
    const analisisId = primero(
      resultado.analisisId,
      resultado.idAnalisis
    );

    const analisis = await leerDocumento(
      "analisis",
      analisisId
    );

    const [configurados, valoresSubcoleccion] =
      await Promise.all([
        obtenerParametrosConfigurados(
          analisisId,
          analisis
        ),

        obtenerValoresResultado(resultado.id),
      ]);

    // Valores individuales ingresados por el bioquímico.

    const registrados = [
      ...extraerParametros(resultado),
      ...valoresSubcoleccion,
    ];

    // Relacionar cada valor con su rango.

    const parametros = combinarParametros(
      configurados,
      registrados
    );

    // =================================================
    // CORRECCIÓN DEL RESULTADO GENERAL
    //
    // Si ENFERMEDAD VIH tiene resultado "positivo",
    // se incluye aunque también existan parámetros
    // como SIDA y EFSFDS.
    // =================================================

    const valorGeneral = obtenerValor(resultado);

    const nombreGeneral = nombreAnalisis(
      analisis || resultado
    );

    if (valorGeneral) {
      const existente = parametros.find(
        (parametro) =>
          normalizar(parametro.nombre) ===
          normalizar(nombreGeneral)
      );

      if (existente) {
        existente.valor = valorGeneral;
      } else {
        parametros.unshift({
          id: `general-${resultado.id}`,
          nombre: nombreGeneral,
          valor: valorGeneral,
          unidad: obtenerUnidad(resultado),
          rango: obtenerRango(resultado),
          observacion: "",
        });
      }
    }

    // Si no hay valores configurados ni resultado
    // general, no inventar información.

    if (parametros.length === 0) {
      parametros.push({
        id: resultado.id,
        nombre: nombreGeneral,
        valor: "Sin resultado registrado",
        unidad: "-",
        rango: "-",
        observacion: "",
      });
    }

    // =================================================
    // PROFESIONAL QUE VALIDÓ
    // =================================================

    let validador = primero(
      resultado.validadoPorNombre,
      resultado.bioquimicoNombre,
      resultado.nombreValidador
    );

    const validadorId = primero(
      resultado.validadoPor,
      resultado.bioquimicoId,
      resultado.usuarioValidadorId
    );

    if (!validador && validadorId) {
      const usuario = await leerDocumento(
        "usuarios",
        validadorId
      );

      if (usuario) {
        validador = nombrePaciente(usuario);
      }
    }

    return {
      resultado,
      analisis,
      parametros,
      validador: validador || "No registrado",
    };
  }

  // ===================================================
  // ABRIR RESULTADO
  // ===================================================

  async function abrirResultado(resultado: Registro) {
    setModal({
      tipo: "resultado",
      registro: resultado,
    });

    setDetalleResultado(null);
    setCargandoModal(true);

    try {
      const detalle =
        await consultarDetalleResultado(resultado);

      setDetalleResultado(detalle);
    } catch (e) {
      mostrarError(
        "Error",
        e instanceof Error
          ? e.message
          : "No se pudo consultar el resultado."
      );
    } finally {
      setCargandoModal(false);
    }
  }

  // ===================================================
  // GENERAR PDF
  // ===================================================

  async function generarPDF(
    tipo: "resultado" | "venta",
    registro: Registro
  ) {
    if (!pacienteSeleccionado || generandoPDF) {
      return;
    }

    let ventana: Window | null = null;

    if (
      Platform.OS === "web" &&
      typeof window !== "undefined"
    ) {
      ventana = window.open("", "_blank");

      if (!ventana) {
        mostrarError(
          "Ventana bloqueada",
          "Permite las ventanas emergentes para generar el PDF."
        );

        return;
      }

      ventana.document.open();
      ventana.document.write(
        "<html><body>Preparando PDF...</body></html>"
      );
      ventana.document.close();
    }

    try {
      setGenerandoPDF(true);

      const datosLaboratorio =
        laboratorio ||
        (await obtenerLaboratorio(laboratorioId));

      let html = "";

      if (tipo === "resultado") {
        const detalle =
          detalleResultado?.resultado.id ===
          registro.id
            ? detalleResultado
            : await consultarDetalleResultado(registro);

        html = construirPDFResultado(
          pacienteSeleccionado,
          detalle,
          datosLaboratorio
        );
      } else {
        html = construirPDFVenta(
          pacienteSeleccionado,
          registro,
          datosLaboratorio
        );
      }

      await imprimirDocumento(
        html,
        tipo === "resultado"
          ? "Informe de resultados clínicos"
          : "Nota de venta",
        ventana
      );
    } catch (e) {
      if (ventana && !ventana.closed) {
        ventana.close();
      }

      mostrarError(
        "Error al generar PDF",
        e instanceof Error
          ? e.message
          : "No se pudo generar el PDF."
      );
    } finally {
      setGenerandoPDF(false);
    }
  }

  // ===================================================
  // VOLVER A PACIENTES
  // ===================================================

  function volverPacientes() {
    setPacienteSeleccionado(null);
    setResultados([]);
    setVentas([]);
    setModal(null);
    setDetalleResultado(null);
  }

  // ===================================================
  // CARGANDO
  // ===================================================

  if (cargando) {
    return (
      <View style={styles.centrado}>
        <ActivityIndicator
          size="large"
          color="#2563EB"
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
        <Boton
          titulo="← Volver al Dashboard"
          onPress={() => router.replace("/")}
        />

        <View style={styles.encabezado}>
          <Text style={styles.titulo}>
            Resultados de pacientes
          </Text>

          <Text style={styles.subtitulo}>
            Consulta resultados clínicos, rangos de
            referencia y notas de venta.
          </Text>
        </View>

        {error ? (
          <View style={styles.panel}>
            <Text style={styles.errorTexto}>
              {error}
            </Text>
          </View>
        ) : null}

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

            {pacientesFiltrados.length === 0 ? (
              <Text style={styles.sinDatos}>
                No se encontraron pacientes.
              </Text>
            ) : (
              pacientesFiltrados.map((paciente) => (
                <View
                  key={paciente.id}
                  style={styles.tarjeta}
                >
                  <Text style={styles.nombre}>
                    {paciente.nombre}
                  </Text>

                  <Text style={styles.dato}>
                    CI: {paciente.ci || "No registrado"}
                  </Text>

                  <Boton
                    titulo="Ver resultados y notas"
                    onPress={() =>
                      seleccionarPaciente(paciente)
                    }
                  />
                </View>
              ))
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

            <View style={styles.panel}>
              <Text style={styles.nombreGrande}>
                {pacienteSeleccionado.nombre}
              </Text>

              <Text style={styles.dato}>
                CI:{" "}
                {pacienteSeleccionado.ci ||
                  "No registrado"}
              </Text>
            </View>

            {cargandoPaciente ? (
              <View style={styles.panel}>
                <ActivityIndicator
                  color="#2563EB"
                />

                <Text style={styles.textoCargando}>
                  Cargando información...
                </Text>
              </View>
            ) : (
              <>
                <View style={styles.panel}>
                  <Text style={styles.panelTitulo}>
                    Resultados clínicos
                  </Text>

                  {resultados.length === 0 ? (
                    <Text style={styles.sinDatos}>
                      No hay resultados registrados.
                    </Text>
                  ) : (
                    resultados.map((resultado) => (
                      <View
                        key={resultado.id}
                        style={styles.tarjeta}
                      >
                        <Text style={styles.nombre}>
                          {nombreAnalisis(resultado)}
                        </Text>

                        <Text style={styles.dato}>
                          Estado:{" "}
                          {estadoResultado(resultado)}
                        </Text>

                        <Text style={styles.dato}>
                          Fecha:{" "}
                          {fechaTexto(
                            fechaResultado(resultado)
                          )}
                        </Text>

                        <View style={styles.botonesFila}>
                          <Boton
                            titulo="Ver resultado"
                            onPress={() =>
                              abrirResultado(resultado)
                            }
                          />

                          <Boton
                            titulo={
                              generandoPDF
                                ? "Generando..."
                                : "Descargar PDF"
                            }
                            secundario
                            disabled={
                              generandoPDF ||
                              !estaValidado(resultado)
                            }
                            onPress={() =>
                              generarPDF(
                                "resultado",
                                resultado
                              )
                            }
                          />
                        </View>
                      </View>
                    ))
                  )}
                </View>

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
                          {obtenerItemsVenta(venta)
                            .map((item) => item.nombre)
                            .join(", ")}
                        </Text>

                        <Text style={styles.dato}>
                          Fecha:{" "}
                          {fechaTexto(fechaVenta(venta))}
                        </Text>

                        <Text style={styles.dato}>
                          Total:{" "}
                          {moneda(totalVenta(venta))}
                        </Text>

                        <View style={styles.botonesFila}>
                          <Boton
                            titulo="Ver nota de venta"
                            onPress={() =>
                              setModal({
                                tipo: "venta",
                                registro: venta,
                              })
                            }
                          />

                          <Boton
                            titulo="Descargar PDF"
                            secundario
                            disabled={generandoPDF}
                            onPress={() =>
                              generarPDF("venta", venta)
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

      {/* MODAL */}

      <Modal
        visible={modal !== null}
        transparent
        animationType="slide"
        onRequestClose={() => {
          setModal(null);
          setDetalleResultado(null);
        }}
      >
        <View style={styles.modalFondo}>
          <View style={styles.modalContenido}>
            <ScrollView>
              <Text style={styles.panelTitulo}>
                {modal?.tipo === "resultado"
                  ? "Detalle del resultado clínico"
                  : "Detalle de nota de venta"}
              </Text>

              {modal?.tipo === "resultado" ? (
                cargandoModal ? (
                  <ActivityIndicator
                    color="#2563EB"
                    size="large"
                  />
                ) : detalleResultado ? (
                  <>
                    <Text style={styles.nombre}>
                      {nombreAnalisis(
                        detalleResultado.analisis ||
                          detalleResultado.resultado
                      )}
                    </Text>

                    <Text style={styles.dato}>
                      Paciente:{" "}
                      {pacienteSeleccionado?.nombre}
                    </Text>

                    <Text style={styles.dato}>
                      Estado:{" "}
                      {estadoResultado(
                        detalleResultado.resultado
                      )}
                    </Text>

                    <Text style={styles.dato}>
                      Registro:{" "}
                      {fechaTexto(
                        detalleResultado.resultado
                          .fechaRegistro
                      )}
                    </Text>

                    <Text style={styles.dato}>
                      Validación:{" "}
                      {fechaTexto(
                        detalleResultado.resultado
                          .fechaValidacion
                      )}
                    </Text>

                    <Text style={styles.subtituloModal}>
                      Parámetros y resultados
                    </Text>

                    <ScrollView horizontal>
                      <View style={styles.tabla}>
                        <View style={styles.tablaFila}>
                          <Text style={styles.columna}>
                            Parámetro
                          </Text>

                          <Text style={styles.columna}>
                            Resultado
                          </Text>

                          <Text style={styles.columna}>
                            Referencia
                          </Text>
                        </View>

                        {detalleResultado.parametros.map(
                          (parametro, index) => (
                            <View
                              key={`${parametro.id}-${index}`}
                              style={styles.tablaFila}
                            >
                              <Text style={styles.columna}>
                                {parametro.nombre}
                              </Text>

                              <Text style={styles.columna}>
                                {parametro.valor}
                              </Text>

                              <Text style={styles.columna}>
                                {referenciaConUnidad(
                                  parametro
                                )}
                              </Text>
                            </View>
                          )
                        )}
                      </View>
                    </ScrollView>

                    <Text style={styles.dato}>
                      Observaciones:{" "}
                      {primero(
                        detalleResultado.resultado
                          .observaciones,
                        detalleResultado.resultado
                          .observacion,
                        "No registradas"
                      )}
                    </Text>

                    <Text style={styles.dato}>
                      Validado por:{" "}
                      {detalleResultado.validador}
                    </Text>
                  </>
                ) : (
                  <Text style={styles.sinDatos}>
                    No se pudo cargar el detalle.
                  </Text>
                )
              ) : null}

              {modal?.tipo === "venta" ? (
                <>
                  <Text style={styles.dato}>
                    Paciente:{" "}
                    {pacienteSeleccionado?.nombre}
                  </Text>

                  <Text style={styles.dato}>
                    Fecha:{" "}
                    {fechaTexto(
                      fechaVenta(modal.registro)
                    )}
                  </Text>

                  <Text style={styles.dato}>
                    Método de pago:{" "}
                    {primero(
                      modal.registro.metodoPago,
                      "No registrado"
                    )}
                  </Text>

                  <Text style={styles.dato}>
                    Total:{" "}
                    {moneda(
                      totalVenta(modal.registro)
                    )}
                  </Text>
                </>
              ) : null}

              <View style={styles.botonesFila}>
                {modal ? (
                  <Boton
                    titulo={
                      generandoPDF
                        ? "Generando..."
                        : "Descargar PDF"
                    }
                    disabled={
                      generandoPDF || cargandoModal
                    }
                    onPress={() =>
                      generarPDF(
                        modal.tipo,
                        modal.registro
                      )
                    }
                  />
                ) : null}

                <Boton
                  titulo="Cerrar"
                  secundario
                  onPress={() => {
                    setModal(null);
                    setDetalleResultado(null);
                  }}
                />
              </View>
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
    backgroundColor: "#F1F5F9",
  },

  contenido: {
    padding: 20,
    paddingBottom: 50,
  },

  centrado: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },

  textoCargando: {
    color: "#64748B",
    marginTop: 12,
  },

  encabezado: {
    backgroundColor: "#EFF6FF",
    borderWidth: 1,
    borderColor: "#BFDBFE",
    borderRadius: 16,
    padding: 22,
    marginTop: 20,
    marginBottom: 22,
  },

  titulo: {
    fontSize: 25,
    fontWeight: "900",
    color: "#19385F",
  },

  subtitulo: {
    color: "#64748B",
    fontSize: 14,
    marginTop: 10,
    lineHeight: 21,
  },

  panel: {
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#DBEAFE",
    borderRadius: 15,
    padding: 20,
    marginBottom: 18,
  },

  panelTitulo: {
    fontSize: 19,
    fontWeight: "900",
    color: "#19385F",
    marginBottom: 15,
  },

  input: {
    borderWidth: 1,
    borderColor: "#CBD5E1",
    borderRadius: 10,
    padding: 14,
    color: "#334155",
    marginBottom: 15,
  },

  textoCantidad: {
    color: "#64748B",
    marginBottom: 15,
  },

  tarjeta: {
    borderWidth: 1,
    borderColor: "#DBEAFE",
    borderRadius: 12,
    padding: 18,
    marginBottom: 12,
    backgroundColor: "#FFFFFF",
  },

  nombre: {
    fontSize: 16,
    fontWeight: "800",
    color: "#19385F",
    marginBottom: 10,
  },

  nombreGrande: {
    fontSize: 20,
    fontWeight: "900",
    color: "#19385F",
  },

  dato: {
    fontSize: 12,
    color: "#475569",
    marginTop: 8,
    lineHeight: 19,
  },

  boton: {
    backgroundColor: "#2563EB",
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 9,
    alignSelf: "flex-start",
    marginTop: 14,
  },

  botonSecundario: {
    backgroundColor: "#E2E8F0",
  },

  botonDeshabilitado: {
    opacity: 0.5,
  },

  botonTexto: {
    color: "#FFFFFF",
    fontWeight: "800",
    fontSize: 12,
  },

  botonTextoSecundario: {
    color: "#19385F",
  },

  botonesFila: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },

  separacion: {
    marginBottom: 16,
  },

  sinDatos: {
    color: "#64748B",
    paddingVertical: 12,
  },

  errorTexto: {
    color: "#DC2626",
  },

  modalFondo: {
    flex: 1,
    justifyContent: "center",
    backgroundColor: "rgba(15,23,42,0.65)",
    padding: 15,
  },

  modalContenido: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    padding: 20,
    maxHeight: "90%",
  },

  subtituloModal: {
    fontSize: 16,
    fontWeight: "800",
    color: "#19385F",
    marginTop: 22,
    marginBottom: 12,
  },

  tabla: {
    minWidth: 600,
  },

  tablaFila: {
    flexDirection: "row",
    borderBottomWidth: 1,
    borderBottomColor: "#DBEAFE",
    paddingVertical: 12,
  },

  columna: {
    width: 200,
    color: "#334155",
    fontSize: 12,
    paddingHorizontal: 8,
  },
});