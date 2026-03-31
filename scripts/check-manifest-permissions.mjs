import fs from 'node:fs';
import path from 'node:path';

const requiredPermissions = ['activeTab', 'tabs', 'storage', 'scripting', 'sidePanel', 'downloads'];
const disallowedPermissions = ['declarativeNetRequest'];
const requiredOptionalHostPermissions = ['http://*/*', 'https://*/*'];
const manifestPath = path.resolve(process.cwd(), 'dist/manifest.json');

if (!fs.existsSync(manifestPath)) {
  throw new Error(`Build verification failed: ${manifestPath} not found.`);
}

const raw = fs.readFileSync(manifestPath, 'utf8');
const manifest = JSON.parse(raw);
const permissions = Array.isArray(manifest.permissions) ? manifest.permissions : [];
const optionalHostPermissions = Array.isArray(manifest.optional_host_permissions) ? manifest.optional_host_permissions : [];
const missing = requiredPermissions.filter((permission) => !permissions.includes(permission));
const disallowed = disallowedPermissions.filter((permission) => permissions.includes(permission));
const missingOptionalHosts = requiredOptionalHostPermissions.filter((origin) => !optionalHostPermissions.includes(origin));

if (missing.length) {
  throw new Error(
    `Build verification failed: dist/manifest.json is missing required permissions: ${missing.join(', ')}`
  );
}

if (disallowed.length) {
  throw new Error(
    `Build verification failed: dist/manifest.json contains disallowed permissions: ${disallowed.join(', ')}`
  );
}

if (missingOptionalHosts.length) {
  throw new Error(
    `Build verification failed: dist/manifest.json is missing required optional_host_permissions: ${missingOptionalHosts.join(', ')}`
  );
}

if (Array.isArray(manifest.host_permissions) && manifest.host_permissions.length > 0) {
  throw new Error('Build verification failed: dist/manifest.json should not include persistent host_permissions.');
}

console.log(`Manifest permission hardening check passed for ${manifestPath}.`);
