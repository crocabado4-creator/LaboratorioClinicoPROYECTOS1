import { useEffect, useState } from "react";

import { obtenerPermisosRol } from "../services/rolesService";
import { obtenerPersonalizacion } from "../services/personalizacionService";
import { cerrarSesionFirebase } from "../services/sessionService";

import GestionRoles from "./GestionRoles";
import ConfiguracionLaboratorio from "./ConfiguracionLaboratorio";
import GestionPersonal from "./GestionPersonal";
import GestionPacientes from "./GestionPacientes";
import GestionAnalisis from "./GestionAnalisis";
import GestionSolicitudes from "./GestionSolicitudes";
import GestionVentas from "./GestionVentas";

import ModuloMuestras from "./ModuloMuestras";
import ModuloAdministracionSprint3 from "./ModuloAdministracionSprint3";
import NotificacionesRecepcion from "./NotificacionesRecepcion";

import HistorialPacientes from "./HistorialPacientes";
import ResultadosRecepcion from "./ResultadosRecepcion";

import SuperAdminDashboard from "./SuperAdminDashboard";
import SuperAdminLaboratorios from "./SuperAdminLaboratorios";
import SuperAdminPersonalizacion from "./SuperAdminPersonalizacion";
import SuperAdminAdministradores from "./SuperAdminAdministradores";
import SuperAdminUsuarios from "./SuperAdminUsuarios";
import SuperAdminRoles from "./SuperAdminRoles";
import SuperAdminAuditoria from "./SuperAdminAuditoria";

// =====================================================
// UTILIDADES
// =====================================================

function normalizarRol(valor) {
  const original =
    valor && typeof valor === "object"
      ? valor.id || valor.nombre || valor.nombreRol || ""
      : valor || "";

  return String(original)
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function normalizarTexto(valor) {
  return String(valor || "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function nombreRol(rol) {
  const nombres = {
    super_admin: "Super Administrador",
    administrador: "Administrador",
    recepcionista: "Recepcionista",
    bioquimico: "Bioquímico",
    paciente: "Paciente",
  };

  return nombres[rol] || rol || "Sin rol";
}

function validarColor(color) {
  return (
    typeof color === "string" &&
    /^#[0-9A-Fa-f]{6}$/.test(color)
  );
}

function rgba(hex, transparencia = 1) {
  if (!validarColor(hex)) {
    return `rgba(37,99,235,${transparencia})`;
  }

  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);

  return `rgba(${r},${g},${b},${transparencia})`;
}

function iniciales(nombre) {
  const partes = String(nombre || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  if (!partes.length) {
    return "LC";
  }

  if (partes.length === 1) {
    return partes[0].slice(0, 2).toUpperCase();
  }

  return (
    partes[0][0] + partes[partes.length - 1][0]
  ).toUpperCase();
}

function obtenerSaludo() {
  const hora = new Date().getHours();

  if (hora >= 5 && hora < 12) {
    return "Buenos días";
  }

  if (hora >= 12 && hora < 19) {
    return "Buenas tardes";
  }

  return "Buenas noches";
}

function obtenerFecha() {
  return new Date().toLocaleDateString("es-BO", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

// =====================================================
// ESTILOS DEL DASHBOARD
// =====================================================

const ESTILOS = `
  .lc-dashboard,
  .lc-dashboard *,
  .lc-module-page,
  .lc-module-page * {
    box-sizing: border-box;
  }

  .lc-dashboard {
    --lc-primary: #19385f;
    --lc-text: #172b4d;
    --lc-muted: #75869d;
    --lc-border: #e3eaf3;
    --lc-background: #f5f8fc;

    min-height: 100vh;

    background:
      radial-gradient(
        ellipse at top right,
        rgba(219,234,254,0.55),
        transparent 35%
      ),
      #f5f8fc;

    color: var(--lc-text);

    font-family:
      Inter,
      -apple-system,
      BlinkMacSystemFont,
      "Segoe UI",
      Arial,
      sans-serif;
  }

  .lc-dashboard button,
  .lc-dashboard input {
    font: inherit;
  }

  .lc-dashboard button {
    cursor: pointer;
  }

  .lc-dashboard button:focus-visible,
  .lc-dashboard input:focus-visible {
    outline: 3px solid #93c5fd;
    outline-offset: 3px;
  }

  /* =====================================================
     BARRA SUPERIOR
  ===================================================== */

  .lc-navbar {
    width: 100%;
    background: rgba(255,255,255,0.97);

    border-bottom: 1px solid #e6edf5;

    box-shadow:
      0 3px 18px rgba(25,56,95,0.035);
  }

  .lc-navbar-content {
    max-width: 1480px;
    min-height: 83px;

    margin: auto;
    padding: 14px 28px;

    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 20px;
  }

  .lc-brand {
    display: flex;
    align-items: center;
    gap: 13px;
    min-width: 0;
  }

  .lc-brand-logo {
    width: 50px;
    height: 50px;

    display: grid;
    place-items: center;

    flex-shrink: 0;

    border-radius: 15px;

    background:
      linear-gradient(140deg,#19385f,#2563eb);

    color: white;
    font-size: 26px;

    box-shadow:
      0 8px 20px rgba(37,99,235,0.16);

    overflow: hidden;
  }

  .lc-brand-logo img {
    width: 100%;
    height: 100%;
    object-fit: contain;
    background: white;
    padding: 5px;
  }

  .lc-brand-details {
    min-width: 0;
  }

  .lc-brand-details strong {
    display: block;

    max-width: 380px;

    color: #19385f;
    font-size: 16px;
    font-weight: 850;

    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .lc-brand-details small {
    display: block;

    margin-top: 5px;

    color: #8b99ac;
    font-size: 10px;
    font-weight: 700;

    letter-spacing: 1px;
  }

  .lc-navbar-right {
    display: flex;
    align-items: center;
    gap: 16px;
  }

  .lc-online {
    display: flex;
    align-items: center;
    gap: 8px;

    padding: 9px 13px;

    background: #ecfdf5;
    color: #047857;

    border: 1px solid #d1fae5;
    border-radius: 30px;

    font-size: 11px;
    font-weight: 800;
    white-space: nowrap;
  }

  .lc-online-dot {
    display: inline-block;

    width: 8px;
    height: 8px;

    border-radius: 50%;
    background: #10b981;

    box-shadow:
      0 0 0 3px rgba(16,185,129,0.13);
  }

  .lc-user {
    display: flex;
    align-items: center;
    gap: 11px;

    padding-left: 15px;
    border-left: 1px solid #e2e8f0;
  }

  .lc-user-avatar {
    display: grid;
    place-items: center;

    width: 43px;
    height: 43px;

    border-radius: 13px;

    color: #1d4ed8;
    background: #e9f0ff;

    font-size: 13px;
    font-weight: 900;

    flex-shrink: 0;
  }

  .lc-user-details strong {
    display: block;

    color: #19385f;
    font-size: 12px;
    font-weight: 850;
  }

  .lc-user-details small {
    display: block;

    color: #8c9aaf;
    font-size: 10px;
    margin-top: 4px;
  }

  /* =====================================================
     CONTENEDOR
  ===================================================== */

  .lc-container {
    max-width: 1480px;

    padding: 30px 28px 60px;
    margin: 0 auto;
  }

  .lc-breadcrumb {
    display: flex;
    align-items: center;
    gap: 9px;

    margin-bottom: 20px;

    color: #94a3b8;
    font-size: 11px;
    font-weight: 700;
  }

  .lc-breadcrumb-current {
    color: #2563eb;
  }

  /* =====================================================
     BIENVENIDA
  ===================================================== */

  .lc-hero {
    position: relative;

    display: flex;
    align-items: center;
    justify-content: space-between;

    gap: 30px;

    min-height: 240px;

    padding: 37px 42px;

    border-radius: 25px;
    overflow: hidden;
    isolation: isolate;

    margin-bottom: 24px;
  }

  .lc-hero::before {
    content: "";

    position: absolute;

    width: 340px;
    height: 340px;

    right: -95px;
    top: -200px;

    border-radius: 50%;

    background:
      rgba(255,255,255,0.12);

    z-index: -1;
  }

  .lc-hero::after {
    content: "";

    position: absolute;

    width: 310px;
    height: 310px;

    bottom: -230px;
    right: 170px;

    border: 1px solid
      rgba(255,255,255,0.18);

    border-radius: 50%;

    z-index: -1;
  }

  .lc-hero-content {
    position: relative;
    z-index: 2;

    max-width: 800px;
    min-width: 0;
  }

  .lc-hero-label {
    display: inline-flex;
    align-items: center;
    gap: 8px;

    padding: 8px 13px;

    margin-bottom: 18px;

    border-radius: 30px;

    background:
      rgba(255,255,255,0.14);

    border:
      1px solid rgba(255,255,255,0.18);

    color: white;

    font-size: 10px;
    font-weight: 850;
    letter-spacing: 1.3px;
  }

  .lc-hero h1 {
    margin: 0 0 13px;

    color: white;

    font-size: clamp(27px,3vw,39px);
    font-weight: 900;

    line-height: 1.2;
    letter-spacing: -1px;
  }

  .lc-hero p {
    max-width: 670px;

    margin: 0;

    color: rgba(255,255,255,0.9);

    font-size: 13px;
    line-height: 1.9;
  }

  .lc-hero-badges {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;

    margin-top: 23px;
  }

  .lc-hero-badge {
    padding: 9px 13px;

    border-radius: 9px;

    background: rgba(255,255,255,0.14);

    border: 1px solid
      rgba(255,255,255,0.14);

    color: white;

    font-size: 11px;
    font-weight: 750;
  }

  .lc-hero-art {
    position: relative;

    display: grid;
    place-items: center;

    width: 175px;
    height: 175px;

    flex-shrink: 0;
  }

  .lc-hero-circle {
    position: absolute;
    inset: 3px;

    border: 1px solid
      rgba(255,255,255,0.22);

    border-radius: 50%;
  }

  .lc-hero-circle::before {
    content: "";

    position: absolute;

    top: 17px;
    left: 17px;

    width: 12px;
    height: 12px;

    border-radius: 50%;
    background: white;
  }

  .lc-hero-icon {
    display: grid;
    place-items: center;

    width: 120px;
    height: 120px;

    border-radius: 30px;

    background:
      rgba(255,255,255,0.15);

    border: 1px solid
      rgba(255,255,255,0.24);

    font-size: 61px;

    box-shadow:
      0 15px 30px rgba(0,0,0,0.1);
  }

  .lc-hero-icon img {
    width: 85%;
    height: 85%;

    object-fit: contain;
    border-radius: 14px;
  }

  /* =====================================================
     RESUMEN DE CUENTA
  ===================================================== */

  .lc-summary {
    display: grid;

    grid-template-columns:
      repeat(4,minmax(0,1fr));

    gap: 15px;

    margin-bottom: 37px;
  }

  .lc-info-card {
    display: flex;
    align-items: center;
    gap: 14px;

    min-width: 0;
    min-height: 94px;

    padding: 18px;

    background: white;

    border: 1px solid #e4eaf2;
    border-radius: 17px;

    box-shadow:
      0 4px 16px rgba(25,56,95,0.025);
  }

  .lc-info-icon {
    display: grid;
    place-items: center;

    width: 47px;
    height: 47px;

    border-radius: 13px;

    flex-shrink: 0;

    font-size: 22px;
  }

  .lc-info-body {
    min-width: 0;
  }

  .lc-info-label {
    display: block;

    margin-bottom: 7px;

    color: #93a1b3;

    font-size: 9px;
    font-weight: 850;
    letter-spacing: 0.65px;
  }

  .lc-info-value {
    display: block;

    color: #19385f;

    font-size: 12px;
    font-weight: 850;
    line-height: 1.5;

    overflow-wrap: anywhere;
  }

  /* =====================================================
     TÍTULO DE MÓDULOS
  ===================================================== */

  .lc-section-heading {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;

    gap: 20px;

    margin-bottom: 21px;
  }

  .lc-section-eyebrow {
    display: block;

    color: #2563eb;

    font-size: 10px;
    font-weight: 900;
    letter-spacing: 1.3px;

    margin-bottom: 10px;
  }

  .lc-section-title {
    margin: 0 0 8px;

    color: #19385f;

    font-size: 26px;
    font-weight: 900;
    letter-spacing: -0.7px;
  }

  .lc-section-description {
    margin: 0;

    color: #8492a7;

    font-size: 12px;
    line-height: 1.8;
  }

  .lc-module-count {
    display: inline-flex;
    align-items: center;
    gap: 8px;

    padding: 10px 14px;

    background: #eaf1ff;
    color: #2563eb;

    border: 1px solid #dbe7ff;
    border-radius: 11px;

    font-size: 11px;
    font-weight: 850;

    white-space: nowrap;
  }

  /* =====================================================
     HERRAMIENTAS
  ===================================================== */

  .lc-toolbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;

    gap: 15px;

    margin-bottom: 23px;
  }

  .lc-search {
    display: flex;
    align-items: center;
    gap: 11px;

    width: 100%;
    max-width: 410px;

    padding: 0 15px;

    background: white;

    border: 1px solid #e0e8f1;
    border-radius: 12px;

    transition:
      border-color 0.2s,
      box-shadow 0.2s;
  }

  .lc-search:focus-within {
    border-color: #93b4fa;

    box-shadow:
      0 0 0 4px rgba(37,99,235,0.07);
  }

  .lc-search-icon {
    color: #94a3b8;

    font-size: 20px;
  }

  .lc-search input {
    width: 100%;
    height: 46px;

    border: none;
    outline: none;

    background: transparent;

    color: #19385f;

    font-size: 12px;
  }

  .lc-search input::placeholder {
    color: #a0acbc;
  }

  .lc-clear {
    width: 25px;
    height: 25px;

    display: grid;
    place-items: center;

    border: none;
    border-radius: 7px;

    background: #f1f5f9;
    color: #64748b;

    padding: 0;
  }

  .lc-category-filters {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }

  .lc-filter {
    padding: 10px 13px;

    background: white;

    border: 1px solid #e2e8f0;
    border-radius: 10px;

    color: #71839b;

    font-size: 11px;
    font-weight: 800;

    transition: all 0.2s;
  }

  .lc-filter:hover {
    border-color: #bfdbfe;
    color: #2563eb;
  }

  .lc-filter.active {
    background: #19385f;
    color: white;

    border-color: #19385f;

    box-shadow:
      0 5px 13px rgba(25,56,95,0.13);
  }

  /* =====================================================
     TARJETAS
  ===================================================== */

  .lc-modules-grid {
    display: grid;

    grid-template-columns:
      repeat(3,minmax(0,1fr));

    gap: 20px;
  }

  .lc-module-card {
    position: relative;

    display: flex;
    flex-direction: column;

    min-width: 0;
    min-height: 280px;

    padding: 25px;

    background: white;

    border: 1px solid #e1e9f2;
    border-radius: 21px;

    box-shadow:
      0 5px 20px rgba(25,56,95,0.035);

    transition:
      transform 0.22s ease,
      box-shadow 0.22s ease,
      border-color 0.22s ease;

    overflow: hidden;
  }

  .lc-module-card::before {
    content: "";

    position: absolute;

    left: 0;
    right: 0;
    top: 0;

    height: 4px;

    background: var(--card-color);

    opacity: 0;

    transition: opacity 0.2s;
  }

  .lc-module-card:hover {
    transform: translateY(-5px);

    border-color: var(--card-border);

    box-shadow:
      0 18px 35px rgba(25,56,95,0.09);
  }

  .lc-module-card:hover::before {
    opacity: 1;
  }

  .lc-module-top {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 10px;

    margin-bottom: 24px;
  }

  .lc-module-icon {
    display: grid;
    place-items: center;

    width: 68px;
    height: 68px;

    border-radius: 19px;

    background: var(--card-background);

    font-size: 32px;

    flex-shrink: 0;

    transition: transform 0.2s;
  }

  .lc-module-card:hover .lc-module-icon {
    transform: scale(1.06);
  }

  .lc-module-category {
    display: inline-block;

    padding: 8px 10px;

    border-radius: 9px;

    background: #f5f7fa;
    color: #8090a5;

    font-size: 10px;
    font-weight: 800;

    text-align: center;
  }

  .lc-module-card h3 {
    margin: 0 0 12px;

    color: #19385f;

    font-size: 18px;
    font-weight: 900;

    line-height: 1.35;
    letter-spacing: -0.35px;
  }

  .lc-module-card p {
    flex: 1;

    margin: 0 0 23px;

    color: #7889a1;

    font-size: 12px;
    line-height: 1.85;
  }

  .lc-module-action {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;

    width: 100%;
    min-height: 46px;

    padding: 12px 16px;

    border: 1px solid transparent;
    border-radius: 11px;

    background: var(--card-background);
    color: var(--card-color);

    font-size: 12px;
    font-weight: 900;

    transition:
      background 0.2s,
      color 0.2s;
  }

  .lc-module-action:hover {
    background: var(--card-color);
    color: white;
  }

  .lc-action-arrow {
    font-size: 21px;
    line-height: 1;

    transition: transform 0.2s;
  }

  .lc-module-action:hover .lc-action-arrow {
    transform: translateX(4px);
  }

  /* =====================================================
     SIN MÓDULOS
  ===================================================== */

  .lc-empty {
    padding: 55px 25px;

    text-align: center;

    background: white;

    border: 1px dashed #cbd5e1;
    border-radius: 19px;
  }

  .lc-empty-icon {
    font-size: 40px;
    margin-bottom: 15px;
  }

  .lc-empty h3 {
    margin: 0 0 10px;
    color: #19385f;
    font-size: 18px;
  }

  .lc-empty p {
    margin: 0;
    color: #8493a6;
    font-size: 12px;
  }

  /* =====================================================
     PIE DE PÁGINA
  ===================================================== */

  .lc-footer {
    display: flex;
    align-items: center;
    justify-content: space-between;

    gap: 20px;

    margin-top: 35px;
    padding: 20px 23px;

    background: white;

    border: 1px solid #e2e8f0;
    border-radius: 16px;
  }

  .lc-footer-info {
    display: flex;
    align-items: center;
    gap: 13px;

    min-width: 0;
  }

  .lc-footer-icon {
    display: grid;
    place-items: center;

    width: 42px;
    height: 42px;

    border-radius: 12px;
    background: #eff6ff;

    font-size: 21px;
    flex-shrink: 0;
  }

  .lc-footer-info strong {
    display: block;

    color: #19385f;

    font-size: 12px;
    font-weight: 850;
  }

  .lc-footer-info small {
    display: block;

    margin-top: 5px;

    color: #94a3b8;
    font-size: 10px;

    overflow-wrap: anywhere;
  }

  .lc-logout {
    display: flex;
    align-items: center;
    gap: 9px;
    justify-content: center;

    padding: 12px 17px;

    background: #fff5f5;
    color: #dc2626;

    border: 1px solid #fee2e2;
    border-radius: 11px;

    font-size: 11px;
    font-weight: 850;
    white-space: nowrap;

    transition: background 0.2s;
  }

  .lc-logout:hover {
    background: #fee2e2;
  }

  .lc-logout:disabled {
    opacity: 0.6;
    cursor: not-allowed;
  }

  /* =====================================================
     CONTENEDOR DE MÓDULOS
  ===================================================== */

  .lc-module-page {
    min-height: 100vh;

    padding: 25px;

    background: #f5f8fc;

    font-family:
      Inter,
      "Segoe UI",
      Arial,
      sans-serif;
  }

  .lc-module-page-inner {
    max-width: 1450px;
    margin: auto;
  }

  .lc-back-button {
    display: inline-flex;
    align-items: center;
    gap: 9px;

    margin-bottom: 20px;
    padding: 12px 18px;

    background: #19385f;
    color: white;

    border: none;
    border-radius: 11px;

    font-size: 12px;
    font-weight: 800;

    cursor: pointer;
  }

  .lc-back-button:hover {
    background: #284f82;
  }

  /* =====================================================
     ESTADOS DE CARGA
  ===================================================== */

  .lc-state-page {
    display: grid;
    place-items: center;

    min-height: 100vh;

    padding: 20px;

    background:
      linear-gradient(
        140deg,
        #0f172a,
        #19385f,
        #2563eb
      );
  }

  .lc-state-card {
    max-width: 420px;
    width: 100%;

    padding: 38px;

    background: white;

    border-radius: 22px;
    text-align: center;

    box-shadow:
      0 25px 55px rgba(0,0,0,0.15);
  }

  .lc-state-icon {
    display: grid;
    place-items: center;

    width: 76px;
    height: 76px;

    margin: 0 auto 18px;

    background: #eaf1ff;

    border-radius: 22px;

    font-size: 37px;
  }

  .lc-state-card h2 {
    color: #19385f;
    margin: 0 0 11px;
  }

  .lc-state-card p {
    color: #64748b;
    font-size: 13px;
    line-height: 1.8;
  }

  /* =====================================================
     RESPONSIVE
  ===================================================== */

  @media (max-width: 1180px) {
    .lc-summary {
      grid-template-columns:
        repeat(2,minmax(0,1fr));
    }

    .lc-modules-grid {
      grid-template-columns:
        repeat(2,minmax(0,1fr));
    }
  }

  @media (max-width: 780px) {
    .lc-navbar-content {
      min-height: 75px;
      padding: 12px 18px;
    }

    .lc-container {
      padding: 22px 16px 45px;
    }

    .lc-brand-details strong {
      max-width: 220px;
      font-size: 13px;
    }

    .lc-online {
      display: none;
    }

    .lc-user-details {
      display: none;
    }

    .lc-user {
      border: none;
      padding: 0;
    }

    .lc-hero {
      padding: 28px;
      min-height: 215px;
    }

    .lc-hero-art {
      display: none;
    }

    .lc-toolbar {
      align-items: stretch;
      flex-direction: column;
    }

    .lc-search {
      max-width: 100%;
    }

    .lc-module-card {
      padding: 23px;
    }
  }

  @media (max-width: 550px) {
    .lc-brand-details strong {
      max-width: 170px;
    }

    .lc-hero {
      padding: 25px 22px;
      border-radius: 20px;
    }

    .lc-hero h1 {
      font-size: 27px;
    }

    .lc-summary {
      grid-template-columns: 1fr;
      gap: 11px;
    }

    .lc-info-card {
      min-height: 77px;
      padding: 14px;
    }

    .lc-section-heading {
      align-items: flex-start;
    }

    .lc-section-title {
      font-size: 22px;
    }

    .lc-module-count {
      padding: 9px 10px;
    }

    .lc-modules-grid {
      grid-template-columns: 1fr;
      gap: 15px;
    }

    .lc-module-card {
      min-height: 255px;
    }

    .lc-footer {
      flex-direction: column;
      align-items: stretch;
    }

    .lc-logout {
      width: 100%;
    }

    .lc-module-page {
      padding: 15px;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .lc-dashboard *,
    .lc-dashboard *::before,
    .lc-dashboard *::after {
      transition-duration: 0.01ms !important;
      animation-duration: 0.01ms !important;
    }
  }
`;

// =====================================================
// COMPONENTE DE ESTADO
// =====================================================

function PantallaEstado({ icono, titulo, texto }) {
  return (
    <>
      <style>{ESTILOS}</style>

      <main className="lc-state-page">
        <section className="lc-state-card">
          <div className="lc-state-icon">
            {icono}
          </div>

          <h2>{titulo}</h2>
          <p>{texto}</p>
        </section>
      </main>
    </>
  );
}

// =====================================================
// CONTENEDOR DE MÓDULOS
// =====================================================

function ContenedorModulo({ children, onVolver }) {
  return (
    <>
      <style>{ESTILOS}</style>

      <main className="lc-module-page">
        <div className="lc-module-page-inner">
          <button
            type="button"
            className="lc-back-button"
            onClick={onVolver}
          >
            ← Volver al Dashboard
          </button>

          {children}
        </div>
      </main>
    </>
  );
}

// =====================================================
// TARJETA DE INFORMACIÓN
// =====================================================

function InfoCard({
  titulo,
  valor,
  icono,
  fondo = "#eff6ff",
  color = "#2563eb",
}) {
  return (
    <article className="lc-info-card">
      <div
        className="lc-info-icon"
        style={{
          background: fondo,
          color,
        }}
      >
        {icono}
      </div>

      <div className="lc-info-body">
        <span className="lc-info-label">
          {titulo}
        </span>

        <strong className="lc-info-value">
          {valor}
        </strong>
      </div>
    </article>
  );
}

// =====================================================
// TARJETA DE MÓDULO
// =====================================================

function ModuloCard({ modulo, onClick }) {
  return (
    <article
      className="lc-module-card"
      style={{
        "--card-color": modulo.color,
        "--card-background": modulo.fondo,
        "--card-border": rgba(
          modulo.color,
          0.35
        ),
      }}
    >
      <div className="lc-module-top">
        <div className="lc-module-icon">
          {modulo.icono}
        </div>

        <span className="lc-module-category">
          {modulo.categoria}
        </span>
      </div>

      <h3>{modulo.titulo}</h3>

      <p>{modulo.descripcion}</p>

      <button
        type="button"
        className="lc-module-action"
        onClick={onClick}
        aria-label={`Abrir ${modulo.titulo}`}
      >
        <span>Abrir módulo</span>

        <span className="lc-action-arrow">→</span>
      </button>
    </article>
  );
}

// =====================================================
// COMPONENTE PRINCIPAL
// =====================================================

export default function Dashboard({ usuario, onLogout }) {
  const [permisos, setPermisos] = useState([]);

  const [
    cargandoPermisos,
    setCargandoPermisos,
  ] = useState(true);

  const [vista, setVista] = useState("dashboard");

  const [laboratorio, setLaboratorio] = useState(null);

  const [
    cerrandoSesion,
    setCerrandoSesion,
  ] = useState(false);

  const [
    busquedaModulos,
    setBusquedaModulos,
  ] = useState("");

  const [
    categoriaActiva,
    setCategoriaActiva,
  ] = useState("Todos");

  // =====================================================
  // IDENTIFICAR ROL
  // =====================================================

  const rol = normalizarRol(usuario?.rol);

  const esSuperAdmin = rol === "super_admin";
  const esAdministrador = rol === "administrador";
  const esRecepcionista = rol === "recepcionista";
  const esBioquimico = rol === "bioquimico";

  // =====================================================
  // CARGAR PERMISOS
  // =====================================================

  useEffect(() => {
    let activo = true;

    async function cargarPermisos() {
      if (!usuario?.rol) {
        setPermisos([]);
        setCargandoPermisos(false);
        return;
      }

      try {
        setCargandoPermisos(true);

        const resultado = await obtenerPermisosRol(
          normalizarRol(usuario.rol)
        );

        if (!activo) {
          return;
        }

        if (Array.isArray(resultado)) {
          setPermisos(resultado);
        } else if (
          resultado &&
          Array.isArray(resultado.permisos)
        ) {
          setPermisos(resultado.permisos);
        } else {
          setPermisos([]);
        }
      } catch (error) {
        console.error(
          "Error cargando permisos:",
          error
        );

        if (activo) {
          setPermisos([]);
        }
      } finally {
        if (activo) {
          setCargandoPermisos(false);
        }
      }
    }

    void cargarPermisos();

    return () => {
      activo = false;
    };
  }, [usuario?.rol]);

  // =====================================================
  // CARGAR PERSONALIZACIÓN
  // =====================================================

  useEffect(() => {
    let activo = true;

    async function cargarLaboratorio() {
      if (!usuario?.laboratorioId) {
        setLaboratorio(null);
        return;
      }

      try {
        const datos = await obtenerPersonalizacion(
          usuario.laboratorioId
        );

        if (activo) {
          setLaboratorio(datos || null);
        }
      } catch (error) {
        console.error(
          "Error cargando personalización:",
          error
        );

        if (activo) {
          setLaboratorio(null);
        }
      }
    }

    void cargarLaboratorio();

    return () => {
      activo = false;
    };
  }, [usuario?.laboratorioId]);

  // =====================================================
  // VERIFICACIÓN DE PERMISOS
  // =====================================================

  const tienePermiso = (permiso) => {
    return permisos.includes(permiso);
  };

  const tieneAlgunPermiso = (lista) => {
    return lista.some((permiso) =>
      permisos.includes(permiso)
    );
  };

  // =====================================================
  // NAVEGACIÓN
  // =====================================================

  const irDashboard = () => {
    setVista("dashboard");

    if (typeof window !== "undefined") {
      window.scrollTo({
        top: 0,
        behavior: "smooth",
      });
    }
  };

  const navegar = (modulo) => {
    // No permitir los módulos Muestras ni Resultados
    // al usuario Recepcionista.

    if (
      esRecepcionista &&
      (
        modulo === "muestras" ||
        modulo === "resultados"
      )
    ) {
      return;
    }

    setVista(modulo);

    if (typeof window !== "undefined") {
      window.scrollTo({
        top: 0,
        behavior: "smooth",
      });
    }
  };

  // =====================================================
  // CERRAR SESIÓN
  // =====================================================

  const cerrarSesion = async () => {
    if (cerrandoSesion) {
      return;
    }

    const confirmar =
      typeof window !== "undefined"
        ? window.confirm("¿Deseas cerrar sesión?")
        : true;

    if (!confirmar) {
      return;
    }

    try {
      setCerrandoSesion(true);

      await cerrarSesionFirebase();

      if (typeof onLogout === "function") {
        onLogout();
      }
    } catch (error) {
      console.error(
        "Error al cerrar sesión:",
        error
      );

      if (typeof window !== "undefined") {
        window.alert(
          "No se pudo cerrar la sesión."
        );
      }
    } finally {
      setCerrandoSesion(false);
    }
  };

  // =====================================================
  // MÓDULOS DISPONIBLES
  // =====================================================

  const modulosDisponibles = [];

  // ROLES Y PERMISOS

  if (
    esAdministrador &&
    tienePermiso("roles.asignar")
  ) {
    modulosDisponibles.push({
      id: "roles",
      icono: "🛡️",
      titulo: "Roles y permisos",
      descripcion:
        "Administra los roles y controla los permisos de acceso del personal.",
      fondo: "#ede9fe",
      color: "#6d28d9",
      categoria: "Administración",
    });
  }

  // CONFIGURACIÓN

  if (
    esAdministrador &&
    tienePermiso("configuracion.editar")
  ) {
    modulosDisponibles.push({
      id: "configuracion",
      icono: "⚙️",
      titulo: "Configuración",
      descripcion:
        "Personaliza los datos y las opciones institucionales del laboratorio.",
      fondo: "#e0f2fe",
      color: "#0369a1",
      categoria: "Administración",
    });
  }

  // PERSONAL

  if (
    esAdministrador &&
    tieneAlgunPermiso([
      "empleados.crear",
      "empleados.ver",
      "empleados.editar",
      "empleados.desactivar",
    ])
  ) {
    modulosDisponibles.push({
      id: "personal",
      icono: "👥",
      titulo: "Personal",
      descripcion:
        "Gestiona los empleados, sus datos y las cuentas del laboratorio.",
      fondo: "#ccfbf1",
      color: "#0f766e",
      categoria: "Administración",
    });
  }

  // PACIENTES

  if (
    tieneAlgunPermiso([
      "pacientes.crear",
      "pacientes.editar",
      "pacientes.ver",
    ])
  ) {
    modulosDisponibles.push({
      id: "pacientes",
      icono: "🧑‍⚕️",
      titulo: "Pacientes",
      descripcion:
        "Registra, consulta y administra la información de los pacientes.",
      fondo: "#dcfce7",
      color: "#15803d",
      categoria: "Gestión clínica",
    });
  }

  // ANÁLISIS CLÍNICOS

  if (
    tieneAlgunPermiso([
      "analisis.crear",
      "analisis.editar",
      "analisis.ver",
    ])
  ) {
    modulosDisponibles.push({
      id: "analisis",
      icono: "🔬",
      titulo: "Análisis clínicos",
      descripcion:
        "Consulta y administra los análisis clínicos disponibles.",
      fondo: "#cffafe",
      color: "#0e7490",
      categoria: "Gestión clínica",
    });
  }

  // SOLICITUDES

  if (esRecepcionista) {
    modulosDisponibles.push({
      id: "solicitudes",
      icono: "📋",
      titulo: "Solicitudes de análisis",
      descripcion:
        "Registra nuevas solicitudes y consulta los análisis solicitados.",
      fondo: "#ede9fe",
      color: "#6d28d9",
      categoria: "Recepción",
    });
  }

  // VENTAS

  if (tienePermiso("ventas.ver")) {
    modulosDisponibles.push({
      id: "ventas",
      icono: "💳",
      titulo: "Ventas",
      descripcion:
        "Consulta las ventas, pagos y órdenes de análisis registrados.",
      fondo: "#fef3c7",
      color: "#a16207",
      categoria: "Recepción",
    });
  }

  // =====================================================
  // MUESTRAS: SOLO BIOQUÍMICO
  // =====================================================

  if (esBioquimico) {
    modulosDisponibles.push({
      id: "muestras",
      icono: "🧪",
      titulo: "Muestras",
      descripcion:
        "Registro, validación y seguimiento de muestras clínicas.",
      fondo: "#ccfbf1",
      color: "#0f766e",
      categoria: "Laboratorio",
    });
  }

  // =====================================================
  // RESULTADOS: NO RECEPCIONISTA
  // =====================================================

  if (
    (esAdministrador || esBioquimico) &&
    tienePermiso("resultados.ver")
  ) {
    modulosDisponibles.push({
      id: "resultados",
      icono: "📊",
      titulo: "Resultados",
      descripcion:
        "Registro, estado, validación e informes de resultados clínicos.",
      fondo: "#dbeafe",
      color: "#1d4ed8",
      categoria: "Laboratorio",
    });
  }

  // NOTIFICACIONES

  if (esRecepcionista) {
    modulosDisponibles.push({
      id: "notificaciones_recepcion",
      icono: "🔔",
      titulo: "Notificaciones",
      descripcion:
        "Revisa las alertas y novedades relacionadas con pacientes y muestras.",
      fondo: "#fee2e2",
      color: "#b91c1c",
      categoria: "Recepción",
    });
  }

  // HISTORIAL DE PACIENTES

  if (esRecepcionista) {
    modulosDisponibles.push({
      id: "historial_pacientes",
      icono: "📚",
      titulo: "Historial de pacientes",
      descripcion:
        "Consulta las solicitudes, órdenes, ventas, muestras y resultados históricos.",
      fondo: "#e0f2fe",
      color: "#0369a1",
      categoria: "Recepción",
    });
  }

  // RESULTADOS Y NOTAS DE VENTA

  if (esRecepcionista) {
    modulosDisponibles.push({
      id: "resultados_recepcion",
      icono: "📄",
      titulo: "Resultados y notas de venta",
      descripcion:
        "Consulta informes de resultados y comprobantes de venta de los pacientes.",
      fondo: "#dcfce7",
      color: "#15803d",
      categoria: "Recepción",
    });
  }

  // PANEL ADMINISTRATIVO

  if (esAdministrador) {
    modulosDisponibles.push({
      id: "sprint3Admin",
      icono: "📈",
      titulo: "Panel del laboratorio",
      descripcion:
        "Revisa estadísticas, reportes y operaciones administrativas.",
      fondo: "#ede9fe",
      color: "#7c3aed",
      categoria: "Administración",
    });
  }

  // =====================================================
  // CATEGORÍAS DISPONIBLES
  // =====================================================

  const categorias = [
    "Todos",
    ...new Set(
      modulosDisponibles.map(
        (modulo) => modulo.categoria
      )
    ),
  ];

  // =====================================================
  // FILTRAR MÓDULOS
  // =====================================================

  const modulosFiltrados = modulosDisponibles.filter(
    (modulo) => {
      const texto = normalizarTexto(
        [
          modulo.titulo,
          modulo.descripcion,
          modulo.categoria,
        ].join(" ")
      );

      const coincideBusqueda = texto.includes(
        normalizarTexto(busquedaModulos)
      );

      const coincideCategoria =
        categoriaActiva === "Todos" ||
        modulo.categoria === categoriaActiva;

      return coincideBusqueda && coincideCategoria;
    }
  );

  // =====================================================
  // USUARIO NO DISPONIBLE
  // =====================================================

  if (!usuario) {
    return (
      <PantallaEstado
        icono="🔒"
        titulo="Sesión no disponible"
        texto="No fue posible cargar la información de tu cuenta."
      />
    );
  }

  // =====================================================
  // CARGANDO PERMISOS
  // =====================================================

  if (cargandoPermisos) {
    return (
      <PantallaEstado
        icono="🧪"
        titulo="Laboratorio Clínico"
        texto="Preparando tu espacio de trabajo..."
      />
    );
  }

  // =====================================================
  // SUPERADMINISTRADOR
  // =====================================================

  if (esSuperAdmin) {
    if (vista === "laboratorios") {
      return (
        <SuperAdminLaboratorios
          permisos={permisos}
          volver={irDashboard}
        />
      );
    }

    if (vista === "personalizacion") {
      return (
        <SuperAdminPersonalizacion
          permisos={permisos}
          volver={irDashboard}
        />
      );
    }

    if (vista === "administradores") {
      return (
        <SuperAdminAdministradores
          permisos={permisos}
          volver={irDashboard}
        />
      );
    }

    if (vista === "usuarios") {
      return (
        <SuperAdminUsuarios volver={irDashboard} />
      );
    }

    if (vista === "roles") {
      return (
        <SuperAdminRoles volver={irDashboard} />
      );
    }

    if (vista === "auditoria") {
      return (
        <SuperAdminAuditoria volver={irDashboard} />
      );
    }

    return (
      <SuperAdminDashboard
        usuario={usuario}
        onLogout={cerrarSesion}
        onNavigate={navegar}
      />
    );
  }

  // =====================================================
  // ROLES
  // =====================================================

  if (
    vista === "roles" &&
    esAdministrador &&
    tienePermiso("roles.asignar")
  ) {
    return (
      <GestionRoles
        usuario={usuario}
        volver={irDashboard}
      />
    );
  }

  // =====================================================
  // CONFIGURACIÓN
  // =====================================================

  if (
    vista === "configuracion" &&
    esAdministrador &&
    tienePermiso("configuracion.editar")
  ) {
    return (
      <ConfiguracionLaboratorio
        usuario={usuario}
        volver={irDashboard}
      />
    );
  }

  // =====================================================
  // PERSONAL
  // =====================================================

  if (
    vista === "personal" &&
    esAdministrador &&
    tieneAlgunPermiso([
      "empleados.crear",
      "empleados.ver",
      "empleados.editar",
      "empleados.desactivar",
    ])
  ) {
    return (
      <GestionPersonal
        usuario={usuario}
        permisos={permisos}
        volver={irDashboard}
      />
    );
  }

  // =====================================================
  // PACIENTES
  // =====================================================

  if (
    vista === "pacientes" &&
    tieneAlgunPermiso([
      "pacientes.crear",
      "pacientes.editar",
      "pacientes.ver",
    ])
  ) {
    return (
      <GestionPacientes
        usuario={usuario}
        permisos={permisos}
        volver={irDashboard}
      />
    );
  }

  // =====================================================
  // ANÁLISIS
  // =====================================================

  if (
    vista === "analisis" &&
    tieneAlgunPermiso([
      "analisis.crear",
      "analisis.editar",
      "analisis.ver",
    ])
  ) {
    return (
      <GestionAnalisis
        usuario={usuario}
        permisos={permisos}
        volver={irDashboard}
      />
    );
  }

  // =====================================================
  // SOLICITUDES
  // =====================================================

  if (
    vista === "solicitudes" &&
    esRecepcionista
  ) {
    return (
      <GestionSolicitudes
        usuario={usuario}
        onVolver={irDashboard}
      />
    );
  }

  // =====================================================
  // VENTAS
  // =====================================================

  if (
    vista === "ventas" &&
    tienePermiso("ventas.ver")
  ) {
    return (
      <GestionVentas
        usuario={usuario}
        onVolver={irDashboard}
      />
    );
  }

  // =====================================================
  // MUESTRAS: SOLO BIOQUÍMICO
  // =====================================================

  if (
    vista === "muestras" &&
    esBioquimico
  ) {
    return (
      <ModuloMuestras
        usuario={usuario}
        tipo="muestras"
        onVolver={irDashboard}
      />
    );
  }

  // =====================================================
  // RESULTADOS: SOLO ADMINISTRADOR Y BIOQUÍMICO
  // =====================================================

  if (
    vista === "resultados" &&
    (esAdministrador || esBioquimico) &&
    tienePermiso("resultados.ver")
  ) {
    return (
      <ModuloMuestras
        usuario={usuario}
        tipo="resultados"
        onVolver={irDashboard}
      />
    );
  }

  // =====================================================
  // NOTIFICACIONES DE RECEPCIÓN
  // =====================================================

  if (
    vista === "notificaciones_recepcion" &&
    esRecepcionista
  ) {
    return (
      <ContenedorModulo onVolver={irDashboard}>
        <NotificacionesRecepcion
          laboratorioId={usuario.laboratorioId}
          usuarioId={usuario.uid || usuario.id}
        />
      </ContenedorModulo>
    );
  }

  // =====================================================
  // HISTORIAL DE PACIENTES
  // =====================================================

  if (
    vista === "historial_pacientes" &&
    esRecepcionista
  ) {
    return (
      <ContenedorModulo onVolver={irDashboard}>
        <HistorialPacientes usuario={usuario} />
      </ContenedorModulo>
    );
  }

  // =====================================================
  // RESULTADOS Y NOTAS DE VENTA
  // =====================================================

  if (
    vista === "resultados_recepcion" &&
    esRecepcionista
  ) {
    return (
      <ContenedorModulo onVolver={irDashboard}>
        <ResultadosRecepcion usuario={usuario} />
      </ContenedorModulo>
    );
  }

  // =====================================================
  // PANEL ADMINISTRATIVO
  // =====================================================

  if (
    vista === "sprint3Admin" &&
    esAdministrador
  ) {
    return (
      <ModuloAdministracionSprint3
        usuario={usuario}
        permisos={permisos}
        onVolver={irDashboard}
        volver={irDashboard}
      />
    );
  }

  // =====================================================
  // PERSONALIZACIÓN DEL LABORATORIO
  // =====================================================

  const colorPrimario = validarColor(
    laboratorio?.colorPrimario
  )
    ? laboratorio.colorPrimario
    : "#19385f";

  const colorSecundario = validarColor(
    laboratorio?.colorSecundario
  )
    ? laboratorio.colorSecundario
    : "#2563eb";

  const nombreLaboratorio =
    laboratorio?.nombreVisible ||
    laboratorio?.nombre ||
    "Laboratorio Clínico";

  const nombreUsuario = [
    usuario?.nombre,
    usuario?.apellido,
  ]
    .filter(Boolean)
    .join(" ")
    .trim();

  const logoUrl = laboratorio?.logoUrl || "";

  // =====================================================
  // INTERFAZ PRINCIPAL
  // =====================================================

  return (
    <main className="lc-dashboard">
      <style>{ESTILOS}</style>

      {/* BARRA SUPERIOR */}

      <header className="lc-navbar">
        <div className="lc-navbar-content">
          <div className="lc-brand">
            <div className="lc-brand-logo">
              {logoUrl ? (
                <img
                  src={logoUrl}
                  alt="Logo del laboratorio"
                />
              ) : (
                "🧬"
              )}
            </div>

            <div className="lc-brand-details">
              <strong>{nombreLaboratorio}</strong>

              <small>
                SISTEMA DE GESTIÓN CLÍNICA
              </small>
            </div>
          </div>

          <div className="lc-navbar-right">
            <div className="lc-online">
              <span className="lc-online-dot" />
              Sesión activa
            </div>

            <div className="lc-user">
              <div className="lc-user-avatar">
                {iniciales(nombreUsuario)}
              </div>

              <div className="lc-user-details">
                <strong>
                  {nombreUsuario || "Usuario"}
                </strong>

                <small>{nombreRol(rol)}</small>
              </div>
            </div>
          </div>
        </div>
      </header>

      {/* CONTENIDO */}

      <div className="lc-container">
        {/* UBICACIÓN */}

        <nav
          className="lc-breadcrumb"
          aria-label="Ubicación actual"
        >
          <span>Inicio</span>
          <span>›</span>
          <span className="lc-breadcrumb-current">
            Panel principal
          </span>
        </nav>

        {/* BIENVENIDA */}

        <section
          className="lc-hero"
          style={{
            background: `linear-gradient(
              115deg,
              ${colorPrimario},
              ${colorSecundario}
            )`,
            boxShadow: `0 18px 40px ${rgba(
              colorPrimario,
              0.17
            )}`,
          }}
        >
          <div className="lc-hero-content">
            <span className="lc-hero-label">
              ✦ PANEL DE CONTROL
            </span>

            <h1>
              {obtenerSaludo()},{" "}
              {usuario.nombre || "bienvenido"}
            </h1>

            <p>
              Bienvenido al sistema de{" "}
              <strong>{nombreLaboratorio}</strong>.
              Gestiona las actividades de tu área y
              accede a las herramientas disponibles
              para tu trabajo.
            </p>

            <div className="lc-hero-badges">
              <span className="lc-hero-badge">
                ◈ {nombreRol(rol)}
              </span>

              <span className="lc-hero-badge">
                ▦ {modulosDisponibles.length} módulos
              </span>

              <span className="lc-hero-badge">
                {obtenerFecha()}
              </span>
            </div>
          </div>

          <div className="lc-hero-art">
            <div className="lc-hero-circle" />

            <div className="lc-hero-icon">
              {logoUrl ? (
                <img
                  src={logoUrl}
                  alt=""
                />
              ) : (
                "🔬"
              )}
            </div>
          </div>
        </section>

        {/* INFORMACIÓN DE LA CUENTA */}

        <section
          className="lc-summary"
          aria-label="Información de la cuenta"
        >
          <InfoCard
            titulo="USUARIO"
            valor={nombreUsuario || "Sin nombre"}
            icono="👤"
            fondo="#eff6ff"
            color="#2563eb"
          />

          <InfoCard
            titulo="CORREO ELECTRÓNICO"
            valor={usuario.email || "No registrado"}
            icono="✉️"
            fondo="#f5f3ff"
            color="#7c3aed"
          />

          <InfoCard
            titulo="ROL ASIGNADO"
            valor={nombreRol(rol)}
            icono="🛡️"
            fondo="#ecfeff"
            color="#0891b2"
          />

          <InfoCard
            titulo="ESTADO DE CUENTA"
            valor="Activo"
            icono="✓"
            fondo="#ecfdf5"
            color="#059669"
          />
        </section>

        {/* MÓDULOS DISPONIBLES */}

        <section>
          <div className="lc-section-heading">
            <div>
              <span className="lc-section-eyebrow">
                ✦ TU ESPACIO DE TRABAJO
              </span>

              <h2 className="lc-section-title">
                Módulos disponibles
              </h2>

              <p className="lc-section-description">
                Selecciona el módulo que necesitas
                para continuar con tus actividades.
              </p>
            </div>

            <span className="lc-module-count">
              ▦ {modulosDisponibles.length} módulos
            </span>
          </div>

          {/* BUSCADOR Y FILTROS */}

          <div className="lc-toolbar">
            <div className="lc-search">
              <span
                className="lc-search-icon"
                aria-hidden="true"
              >
                ⌕
              </span>

              <input
                type="search"
                placeholder="Buscar un módulo..."
                value={busquedaModulos}
                onChange={(evento) =>
                  setBusquedaModulos(
                    evento.target.value
                  )
                }
                aria-label="Buscar módulos"
              />

              {busquedaModulos && (
                <button
                  type="button"
                  className="lc-clear"
                  onClick={() => setBusquedaModulos("")}
                  aria-label="Limpiar búsqueda"
                >
                  ×
                </button>
              )}
            </div>

            <div className="lc-category-filters">
              {categorias.map((categoria) => (
                <button
                  key={categoria}
                  type="button"
                  className={
                    categoriaActiva === categoria
                      ? "lc-filter active"
                      : "lc-filter"
                  }
                  onClick={() =>
                    setCategoriaActiva(categoria)
                  }
                  aria-pressed={
                    categoriaActiva === categoria
                  }
                >
                  {categoria}
                </button>
              ))}
            </div>
          </div>

          {/* TARJETAS */}

          {modulosFiltrados.length > 0 ? (
            <div className="lc-modules-grid">
              {modulosFiltrados.map((modulo) => (
                <ModuloCard
                  key={modulo.id}
                  modulo={modulo}
                  onClick={() =>
                    navegar(modulo.id)
                  }
                />
              ))}
            </div>
          ) : (
            <div className="lc-empty">
              <div className="lc-empty-icon">
                {busquedaModulos ? "🔎" : "🔒"}
              </div>

              <h3>
                {busquedaModulos
                  ? "No encontramos ese módulo"
                  : "No hay módulos disponibles"}
              </h3>

              <p>
                {busquedaModulos
                  ? "Intenta buscar con otro nombre."
                  : "No existen módulos disponibles para esta selección."}
              </p>
            </div>
          )}
        </section>

        {/* PIE DE PÁGINA */}

        <footer className="lc-footer">
          <div className="lc-footer-info">
            <div className="lc-footer-icon">
              🏥
            </div>

            <div>
              <strong>{nombreLaboratorio}</strong>

              <small>
                Sesión iniciada como {nombreRol(rol)}
                {" · "}
                {usuario.email || ""}
              </small>
            </div>
          </div>

          <button
            type="button"
            className="lc-logout"
            onClick={cerrarSesion}
            disabled={cerrandoSesion}
          >
            <span>↪</span>

            {cerrandoSesion
              ? "Cerrando sesión..."
              : "Cerrar sesión"}
          </button>
        </footer>
      </div>
    </main>
  );
}