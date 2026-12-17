export default {
  output: 'export', devIndicators: false, reactStrictMode: true,
  experimental: {cpus: 3},
  webpack(config) {
    config.resolve.extensionAlias = { '.js': ['.js','.ts','.tsx'] }
    return config
  }
}
