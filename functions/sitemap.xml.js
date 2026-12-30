const API_BASE = "https://api.worker.mm-cp.uk";

function escapeXml(value) {
  if (value === null || value === undefined) return "";
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function resolveStaticImageUrl(value) {
  if (!value) return "";
  const trimmed = String(value).trim();
  if (!trimmed || trimmed.startsWith("data:")) return "";

  if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
    try {
      const parsed = new URL(trimmed);
      if (parsed.pathname === "/api/proxy-download") {
        const directUrl = parsed.searchParams.get("url");
        return directUrl ? resolveStaticImageUrl(directUrl) : "";
      }
    } catch (e) { }
    return trimmed;
  }

  const cleanPath = trimmed.replace(/^[/]+/, "");
  if (cleanPath.startsWith("api/files/")) {
    return `${API_BASE}/${cleanPath}`;
  }
  return `${API_BASE}/api/files/${encodeURIComponent(cleanPath)}`;
}

function imageXml(url, caption) {
  if (!url) return "";
  return `    <image:image>\n`
    + `      <image:loc>${escapeXml(url)}</image:loc>\n`
    + `      <image:caption>${escapeXml(caption)}</image:caption>\n`
    + `    </image:image>\n`;
}

export async function onRequest(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  const hostname = url.hostname.toLowerCase();
  const baseUrl = `https://${hostname}`;

  // Fonction pour garantir un format de date valide (YYYY-MM-DD) exigé par Google
  function formatDate(dateString) {
    try {
      if (!dateString) return new Date().toISOString().split("T")[0];
      const d = new Date(dateString);
      if (!isNaN(d.getTime())) {
        return d.toISOString().split("T")[0];
      }
    } catch (e) {}
    return new Date().toISOString().split("T")[0];
  }

  try {
    // 1. Récupération des sorties avec le statut 'direct' ou 'livrée'
    const releasesRes = await env.DB.prepare(
      `SELECT id, updated_at, created_at, cover_url, title, artist_name
       FROM releases
       WHERE LOWER(status) IN ('direct', 'livrée', 'livree')
       ORDER BY created_at DESC`
    ).all();
    const releases = releasesRes.results || [];

    // 2. Récupération des artistes liés à ces sorties, avec leurs images statiques
    const artistsRes = await env.DB.prepare(
      `SELECT DISTINCT a.id, a.created_at, a.name, a.photo, a.logo_url, a.banner_url
       FROM artists a
       JOIN releases r ON (r.user_uid = a.user_uid OR LOWER(r.artist_name) = LOWER(a.name))
       WHERE LOWER(r.status) IN ('direct', 'livrée', 'livree')
       ORDER BY a.created_at DESC`
    ).all();
    const artists = artistsRes.results || [];

    let xml = `<?xml version="1.0" encoding="UTF-8"?>\n`;
    xml += `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n`;

    // Page d'accueil
    xml += `  <url>\n`;
    xml += `    <loc>${escapeXml(baseUrl)}/</loc>\n`;
    xml += `    <changefreq>daily</changefreq>\n`;
    xml += `    <priority>1.0</priority>\n`;
    xml += `  </url>\n`;

    // Boucle sur les sorties filtrées
    for (const row of releases) {
      const lastmod = formatDate(row.updated_at || row.created_at);
      const coverUrl = resolveStaticImageUrl(row.cover_url);
      const releaseTitle = row.title || "Sortie";
      const artistName = row.artist_name || "";
      const coverCaption = artistName
        ? `Pochette de ${releaseTitle} par ${artistName}`
        : `Pochette de ${releaseTitle}`;
      const releaseUrl = `${baseUrl}/sortie.html?id=${encodeURIComponent(row.id)}`;

      xml += `  <url>\n`;
      xml += `    <loc>${escapeXml(releaseUrl)}</loc>\n`;
      xml += `    <lastmod>${lastmod}</lastmod>\n`;
      xml += `    <changefreq>weekly</changefreq>\n`;
      xml += `    <priority>0.8</priority>\n`;
      xml += imageXml(coverUrl, coverCaption);
      xml += `  </url>\n`;
    }

    // Boucle sur les artistes valides
    for (const row of artists) {
      const lastmod = formatDate(row.created_at);
      const artistName = row.name || "Artiste";
      const photoUrl = resolveStaticImageUrl(row.photo);
      const logoUrl = resolveStaticImageUrl(row.logo_url);
      const bannerUrl = resolveStaticImageUrl(row.banner_url);
      const artistUrl = `${baseUrl}/artiste.html?id=${encodeURIComponent(row.id)}`;

      xml += `  <url>\n`;
      xml += `    <loc>${escapeXml(artistUrl)}</loc>\n`;
      xml += `    <lastmod>${lastmod}</lastmod>\n`;
      xml += `    <changefreq>weekly</changefreq>\n`;
      xml += `    <priority>0.7</priority>\n`;
      xml += imageXml(photoUrl, `Photo de profil de ${artistName}`);
      xml += imageXml(logoUrl, `Logo de ${artistName}`);
      xml += imageXml(bannerUrl, `Bannière de ${artistName}`);
      xml += `  </url>\n`;
    }

    xml += `</urlset>`;

    return new Response(xml, {
      status: 200,
      headers: {
        "Content-Type": "application/xml; charset=utf-8",
        "Cache-Control": "public, max-age=3600",
        "Access-Control-Allow-Origin": "*"
      }
    });
  } catch (err) {
    return new Response(`<error>${escapeXml(err.message)}</error>`, {
      status: 500,
      headers: { "Content-Type": "application/xml; charset=utf-8" }
    });
  }
}
