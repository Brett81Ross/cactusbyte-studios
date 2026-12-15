/**
 * R-05 — SchismMatrix -> RIVETEX estimate-handoff contract v1.
 *
 * This module is intentionally domain-neutral. MCX is the first proving ground;
 * SchismMatrix and RIVETEX remain independently usable products.
 */
import { createHash } from 'node:crypto';

export const SCHISMMATRIX_RIVETEX_CONTRACT = 'cactusbyte.schismmatrix-rivetex.estimate-handoff';
export const SCHISMMATRIX_RIVETEX_CONTRACT_VERSION = 1;
export const SCHISMMATRIX_RIVETEX_SUPPORTED_VERSIONS = Object.freeze([1]);
export const SCHISMMATRIX_RIVETEX_DEPRECATED_VERSIONS = Object.freeze([]);
export const SCHISMMATRIX_SOURCE_ENVIRONMENTS = Object.freeze(['production', 'staging', 'dev']);

function stable(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`;
  return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stable(value[key])}`).join(',')}}`;
}

export function sha256Canonical(value) {
  return createHash('sha256').update(stable(value)).digest('hex');
}

function requiredText(value, field) {
  const v = String(value || '').trim();
  if (!v) throw new Error(`${field} is required`);
  return v;
}

function uuidLike(value, field) {
  const v = requiredText(value, field).toLowerCase();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(v)) {
    throw new Error(`${field} must be a UUID`);
  }
  return v;
}

function finiteNonNegative(value, field) {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) throw new Error(`${field} must be a non-negative number`);
  return n;
}

function optionalText(value) {
  if (value == null) return null;
  const v = String(value).trim();
  return v || null;
}

function sha256Hex(value, field) {
  const v = requiredText(value, field).toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(v)) throw new Error(`${field} must be a SHA-256 hex digest`);
  return v;
}

function normalizeEvidencePackage(evidence, scope, commercial) {
  if (!evidence || typeof evidence !== 'object' || Array.isArray(evidence)) {
    throw new Error('evidence must be an object');
  }
  const measurements = Array.isArray(evidence.measurements) ? evidence.measurements : [];
  if (!measurements.length) throw new Error('evidence.measurements must contain at least one measurement');
  const manifest = Array.isArray(evidence.manifest) ? evidence.manifest : [];

  const normalized = {
    measurements: measurements.map((item, index) => ({
      label: requiredText(item?.label, `evidence.measurements[${index}].label`),
      quantity: finiteNonNegative(item?.quantity, `evidence.measurements[${index}].quantity`),
      unit: requiredText(item?.unit, `evidence.measurements[${index}].unit`),
      source: requiredText(item?.source, `evidence.measurements[${index}].source`),
      method: optionalText(item?.method),
      measuredAt: item?.measuredAt ? new Date(requiredText(item.measuredAt, `evidence.measurements[${index}].measuredAt`)).toISOString() : null,
      geometrySha256: item?.geometrySha256 ? sha256Hex(item.geometrySha256, `evidence.measurements[${index}].geometrySha256`) : null
    })),
    conditions: Array.isArray(evidence.conditions) ? evidence.conditions.map((item, index) => ({
      classification: requiredText(item?.classification, `evidence.conditions[${index}].classification`),
      value: requiredText(item?.value, `evidence.conditions[${index}].value`),
      affects: optionalText(item?.affects)
    })) : [],
    hazards: Array.isArray(evidence.hazards) ? evidence.hazards.map((item, index) => ({
      code: requiredText(item?.code, `evidence.hazards[${index}].code`),
      severity: optionalText(item?.severity),
      note: optionalText(item?.note)
    })) : [],
    unknowns: Array.isArray(evidence.unknowns) ? evidence.unknowns.map((item, index) => ({
      code: requiredText(item?.code, `evidence.unknowns[${index}].code`),
      blocksApproval: Boolean(item?.blocksApproval),
      note: optionalText(item?.note)
    })) : [],
    pricing: {
      pricingRuleVersion: commercial.pricingRuleVersion,
      amountCents: commercial.amountCents,
      currency: commercial.currency,
      serviceLines: scope.map(({ serviceId, quantity, unit, amountCents }) => ({ serviceId, quantity, unit, amountCents }))
    },
    policy: evidence.policy && typeof evidence.policy === 'object' && !Array.isArray(evidence.policy) ? {
      ruleVersion: optionalText(evidence.policy.ruleVersion),
      result: optionalText(evidence.policy.result)
    } : { ruleVersion: null, result: null },
    manifest: manifest.map((item, index) => ({
      id: requiredText(item?.id, `evidence.manifest[${index}].id`),
      kind: requiredText(item?.kind, `evidence.manifest[${index}].kind`),
      contentSha256: sha256Hex(item?.contentSha256, `evidence.manifest[${index}].contentSha256`)
    }))
  };
  normalized.packageSha256 = sha256Canonical(normalized);
  return normalized;
}

export function schismMatrixContractVersionState(version) {
  const n = Number(version);
  if (SCHISMMATRIX_RIVETEX_SUPPORTED_VERSIONS.includes(n)) return 'SUPPORTED';
  if (SCHISMMATRIX_RIVETEX_DEPRECATED_VERSIONS.includes(n)) return 'DEPRECATED';
  return 'UNSUPPORTED';
}

export function normalizeSchismMatrixEstimateHandoff(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('payload must be an object');
  if (input.contract !== SCHISMMATRIX_RIVETEX_CONTRACT) throw new Error('unsupported contract');
  const version = Number(input.version);
  if (schismMatrixContractVersionState(version) === 'UNSUPPORTED') throw new Error('unsupported contract version');

  if (input.source?.system != null && String(input.source.system).trim().toLowerCase() !== 'schismmatrix') {
    throw new Error('source.system must be schismmatrix');
  }
  const sourceTenantId = uuidLike(input.source?.tenantId, 'source.tenantId');
  const sourceEnvironment = requiredText(input.source?.environment, 'source.environment').toLowerCase();
  if (!SCHISMMATRIX_SOURCE_ENVIRONMENTS.includes(sourceEnvironment)) throw new Error('source.environment must be production, staging, or dev');
  const estimateId = uuidLike(input.estimateId, 'estimateId');
  const generatedAt = requiredText(input.generatedAt, 'generatedAt');
  if (Number.isNaN(Date.parse(generatedAt))) throw new Error('generatedAt must be ISO-8601');

  const customer = input.customer || {};
  const property = input.property || {};
  const commercial = input.commercial || {};
  const scope = Array.isArray(input.scope) ? input.scope : [];
  if (!scope.length) throw new Error('scope must contain at least one service');

  const normalized = {
    contract: SCHISMMATRIX_RIVETEX_CONTRACT,
    version,
    versionState: schismMatrixContractVersionState(version),
    source: {
      system: 'schismmatrix',
      tenantId: sourceTenantId,
      environment: sourceEnvironment,
      estimateId,
      analysisId: input.source?.analysisId ? String(input.source.analysisId) : null,
      generatedAt: new Date(generatedAt).toISOString()
    },
    customer: {
      name: requiredText(customer.name, 'customer.name'),
      email: customer.email ? String(customer.email).trim().toLowerCase() : null,
      phone: customer.phone ? String(customer.phone).trim() : null
    },
    property: {
      addressLine1: requiredText(property.addressLine1, 'property.addressLine1'),
      addressLine2: property.addressLine2 ? String(property.addressLine2).trim() : null,
      city: requiredText(property.city, 'property.city'),
      region: property.region ? String(property.region).trim() : null,
      postalCode: property.postalCode ? String(property.postalCode).trim() : null,
      countryCode: String(property.countryCode || 'US').trim().toUpperCase()
    },
    scope: scope.map((item, index) => ({
      serviceId: requiredText(item?.serviceId, `scope[${index}].serviceId`),
      label: requiredText(item?.label || item?.serviceId, `scope[${index}].label`),
      quantity: finiteNonNegative(item?.quantity, `scope[${index}].quantity`),
      unit: requiredText(item?.unit, `scope[${index}].unit`),
      amountCents: Math.round(finiteNonNegative(item?.amountCents, `scope[${index}].amountCents`))
    })),
    commercial: {
      status: 'preliminary_non_binding',
      amountCents: Math.round(finiteNonNegative(commercial.amountCents, 'commercial.amountCents')),
      currency: requiredText(commercial.currency || 'USD', 'commercial.currency').toUpperCase(),
      pricingRuleVersion: requiredText(commercial.pricingRuleVersion, 'commercial.pricingRuleVersion')
    },
    evidence: null,
    policy: input.policy && typeof input.policy === 'object' && !Array.isArray(input.policy) ? input.policy : {}
  };
  if (!/^[A-Z]{3}$/.test(normalized.commercial.currency)) throw new Error('commercial.currency must be ISO-4217 style');
  const lineTotal = normalized.scope.reduce((sum, item) => sum + item.amountCents, 0);
  if (lineTotal !== normalized.commercial.amountCents) throw new Error('scope amountCents must sum to commercial.amountCents');
  normalized.evidence = normalizeEvidencePackage(input.evidence, normalized.scope, normalized.commercial);
  return normalized;
}

export function buildSchismMatrixProvenance(input) {
  const snapshot = normalizeSchismMatrixEstimateHandoff(input);
  return {
    source_system: 'schismmatrix',
    source_tenant_id: snapshot.source.tenantId,
    source_environment: snapshot.source.environment,
    source_estimate_id: snapshot.source.estimateId,
    contract: snapshot.contract,
    contract_version: snapshot.version,
    generated_at: snapshot.source.generatedAt,
    commercial_status: snapshot.commercial.status,
    snapshot,
    snapshot_sha256: sha256Canonical(snapshot)
  };
}

export function schismMatrixScopeDescription(input) {
  const snapshot = normalizeSchismMatrixEstimateHandoff(input);
  return snapshot.scope.map((item) => `${item.label}: ${item.quantity} ${item.unit} — ${(item.amountCents / 100).toFixed(2)}`).join('\n');
}

export function schismMatrixEstimateHandoffToRivetexIntake(input, ids) {
  const provenance = buildSchismMatrixProvenance(input);
  const snapshot = provenance.snapshot;
  return {
    opportunity_id: uuidLike(ids?.opportunityId, 'ids.opportunityId'),
    scope_id: uuidLike(ids?.scopeId, 'ids.scopeId'),
    client: {
      id: uuidLike(ids?.clientId, 'ids.clientId'),
      name: snapshot.customer.name,
      email: snapshot.customer.email,
      phone: snapshot.customer.phone
    },
    location: {
      id: uuidLike(ids?.locationId, 'ids.locationId'),
      label: 'SchismMatrix property',
      address_line1: snapshot.property.addressLine1,
      address_line2: snapshot.property.addressLine2,
      city: snapshot.property.city,
      region: snapshot.property.region,
      postal_code: snapshot.property.postalCode,
      country_code: snapshot.property.countryCode
    },
    scope_description: schismMatrixScopeDescription(input),
    source_provenance: {
      source_system: provenance.source_system,
      source_estimate_id: provenance.source_estimate_id,
      contract: provenance.contract,
      contract_version: provenance.contract_version,
      generated_at: provenance.generated_at,
      commercial_status: provenance.commercial_status,
      source_tenant_id: provenance.source_tenant_id,
      source_environment: provenance.source_environment,
      snapshot_sha256: provenance.snapshot_sha256
    }
  };
}

export function schismMatrixImportIdempotencyKey(input) {
  const provenance = buildSchismMatrixProvenance(input);
  return `schismmatrix-handoff:${provenance.source_tenant_id}:${provenance.source_environment}:${provenance.source_estimate_id}:v${provenance.contract_version}`;
}
