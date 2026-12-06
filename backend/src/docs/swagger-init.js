// Swagger UI: memuat spesifikasi yang dibangkitkan server; cookie sesi ikut terkirim (withCredentials)
window.ui = SwaggerUIBundle({
  url: '/api/v1/openapi.json',
  dom_id: '#swagger-ui',
  deepLinking: true,
  docExpansion: 'none',
  filter: true,
  persistAuthorization: true,
  withCredentials: true,
  tagsSorter: 'alpha',
  presets: [SwaggerUIBundle.presets.apis],
  layout: 'BaseLayout',
});
