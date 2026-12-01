/** @type {import('next').NextConfig} */
const nextConfig = {
  serverExternalPackages: ['@rdkit/rdkit', 'exceljs'],
  // WASM не импортируется как JS-модуль, трассировка сама его не подхватывает.
  outputFileTracingIncludes: {
    '/api/inventory': ['./node_modules/@rdkit/rdkit/dist/RDKit_minimal.wasm']
  },
  eslint: { ignoreDuringBuilds: true }
};

export default nextConfig;
