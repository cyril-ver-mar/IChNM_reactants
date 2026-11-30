/** @type {import('next').NextConfig} */
const nextConfig = {
  serverExternalPackages: ['@rdkit/rdkit', 'exceljs'],
  eslint: { ignoreDuringBuilds: true }
};

export default nextConfig;
