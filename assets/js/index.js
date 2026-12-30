const WORKER_URL = "https://api.worker.mm-cp.uk";
const CACHE_DATA_KEY = "mml_home_data_v8";
const CACHE_COLORS_KEY = "mml_cover_colors_v8";
const DEFAULT_FALLBACK_IMG = "https://mm-cp.uk/assets/img/icons/sombre.png";

let colorCache = {};

try {
    colorCache = JSON.parse(localStorage.getItem(CACHE_COLORS_KEY) || "{}");
} catch (_) {
    colorCache = {};
}

function saveColorCache() {
    try {
        localStorage.setItem(CACHE_COLORS_KEY, JSON.stringify(colorCache));
    } catch (_) { }
}

function resolveImageUrl(url) {
    if (!url) return "";
    const clean = url.trim();
    if (clean.startsWith("http://") || clean.startsWith("https://") || clean.startsWith("data:")) {
        return clean;
    }
    const cleanPath = clean.startsWith("/") ? clean : "/" + clean;
    return `${WORKER_URL}${cleanPath.startsWith("/api/") ? cleanPath : "/api/files/" + encodeURIComponent(cleanPath.replace(/^\//, ""))}`;
}

function getReleaseCoverAlt(release) {
    const title = release.title || "Sortie";
    const artist = release.artistName || release.artist_name || "Morgann Music";
    return `Pochette de ${title} par ${artist}`;
}

function getArtistPhotoAlt(artist) {
    return `Photo de profil de ${artist.name || "Artiste"}`;
}

function getColorProbeUrl(resolvedUrl) {
    if (!resolvedUrl) return "";
    if (resolvedUrl.startsWith("data:") || resolvedUrl.startsWith(WORKER_URL)) {
        return resolvedUrl;
    }
    return `${WORKER_URL}/api/proxy-download?url=${encodeURIComponent(resolvedUrl)}`;
}

// Entre-deux équilibré : assez présent pour sublimer la pochette sans baver partout
function computeAdaptivePalette(r, g, b, avgSaturation) {
    if (avgSaturation < 0.16) {
        return {
            strong: "rgba(22, 22, 32, 0.36)",
            soft: "rgba(22, 22, 32, 0.14)",
            border: "rgba(22, 22, 32, 0.18)"
        };
    }

    r /= 255;
    g /= 255;
    b /= 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    let h = 0;
    let s = 0;
    const l = (max + min) / 2;

    if (max !== min) {
        const d = max - min;
        s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
        switch (max) {
            case r:
                h = (g - b) / d + (g < b ? 6 : 0);
                break;
            case g:
                h = (b - r) / d + 2;
                break;
            case b:
                h = (r - g) / d + 4;
                break;
        }
        h /= 6;
    }

    const balancedS = Math.min(0.80, Math.max(0.50, s * 1.18));
    const balancedL = Math.min(0.54, Math.max(0.36, l));

    const hue2rgb = (p, q, t) => {
        if (t < 0) t += 1;
        if (t > 1) t -= 1;
        if (t < 1 / 6) return p + (q - p) * 6 * t;
        if (t < 1 / 2) return q;
        if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
        return p;
    };

    const q = balancedL < 0.5 ? balancedL * (1 + balancedS) : balancedL + balancedS - balancedL * balancedS;
    const p = 2 * balancedL - q;

    const fr = Math.round(hue2rgb(p, q, h + 1 / 3) * 255);
    const fg = Math.round(hue2rgb(p, q, h) * 255);
    const fb = Math.round(hue2rgb(p, q, h - 1 / 3) * 255);

    return {
        strong: `rgba(${fr}, ${fg}, ${fb}, 0.58)`,
        soft: `rgba(${fr}, ${fg}, ${fb}, 0.22)`,
        border: `rgba(${fr}, ${fg}, ${fb}, 0.28)`
    };
}

function setSlotColors(glowEl, cardEl, palette) {
    if (!palette) return;
    if (glowEl) {
        glowEl.style.setProperty("--glow-color", palette.strong);
        glowEl.style.setProperty("--glow-color-soft", palette.soft);
    }
    if (cardEl) {
        cardEl.style.setProperty("--glow-color", palette.strong);
        if (palette.border) {
            cardEl.style.setProperty("--card-tint-border", palette.border);
        }
    }
}

function applyAmbientColor(glowEl, cardEl, imageUrl) {
    if (!imageUrl || !glowEl) return;

    if (colorCache[imageUrl]) {
        setSlotColors(glowEl, cardEl, colorCache[imageUrl]);
        return;
    }

    const probe = new Image();
    probe.crossOrigin = "Anonymous";
    probe.src = getColorProbeUrl(imageUrl);

    probe.onload = () => {
        try {
            const canvas = document.createElement("canvas");
            const ctx = canvas.getContext("2d", { willReadFrequently: true });
            canvas.width = 24;
            canvas.height = 24;
            ctx.drawImage(probe, 0, 0, 24, 24);

            const pixels = ctx.getImageData(0, 0, 24, 24).data;
            let r = 0;
            let g = 0;
            let b = 0;
            let weightTotal = 0;
            let satSum = 0;
            let validCount = 0;

            for (let i = 0; i < pixels.length; i += 4) {
                const pr = pixels[i];
                const pg = pixels[i + 1];
                const pb = pixels[i + 2];
                const pa = pixels[i + 3];
                if (pa < 128) continue;

                const max = Math.max(pr, pg, pb);
                const min = Math.min(pr, pg, pb);
                const saturation = max === 0 ? 0 : (max - min) / max;
                const brightness = max / 255;

                satSum += saturation;
                validCount++;

                if (brightness < 0.06 || (brightness > 0.95 && saturation < 0.08)) continue;

                const weight = 0.25 + Math.pow(saturation, 1.4) * 2.5;
                r += pr * weight;
                g += pg * weight;
                b += pb * weight;
                weightTotal += weight;
            }

            const avgSat = validCount > 0 ? satSum / validCount : 0;
            const palette = weightTotal > 0
                ? computeAdaptivePalette(r / weightTotal, g / weightTotal, b / weightTotal, avgSat)
                : {
                    strong: "rgba(22, 22, 32, 0.36)",
                    soft: "rgba(22, 22, 32, 0.14)",
                    border: "rgba(22, 22, 32, 0.18)"
                };

            colorCache[imageUrl] = palette;
            saveColorCache();
            setSlotColors(glowEl, cardEl, palette);
        } catch (_) {
            setSlotColors(glowEl, cardEl, {
                strong: "rgba(22, 22, 32, 0.36)",
                soft: "rgba(22, 22, 32, 0.14)",
                border: "rgba(22, 22, 32, 0.18)"
            });
        }
    };
}

function createFeaturedReleaseCard(release) {
    const coverUrl = resolveImageUrl(release.coverUrl || release.cover_url || "");
    const slot = document.createElement("div");
    slot.className = "featured-slot";

    const glow = document.createElement("div");
    glow.className = "ambient-glow";

    const card = document.createElement("a");
    card.href = `/sortie?id=${encodeURIComponent(release.id || release._id || "")}`;
    card.className = "featured-card";

    if (coverUrl && colorCache[coverUrl]) {
        setSlotColors(glow, card, colorCache[coverUrl]);
    }

    const coverBox = document.createElement("div");
    coverBox.className = "featured-cover-box";

    const img = document.createElement("img");
    img.src = coverUrl || DEFAULT_FALLBACK_IMG;
    img.alt = getReleaseCoverAlt(release);
    img.onerror = () => {
        img.src = DEFAULT_FALLBACK_IMG;
    };
    coverBox.appendChild(img);

    const info = document.createElement("div");
    info.className = "featured-info";

    const tag = document.createElement("span");
    tag.className = "featured-tag";
    tag.textContent = "Dernière sortie";

    const title = document.createElement("h3");
    title.className = "featured-title";
    title.textContent = release.title || "Sans titre";

    const artist = document.createElement("p");
    artist.className = "featured-artist";
    artist.textContent = release.artistName || release.artist_name || "Morgann Music";

    const cta = document.createElement("span");
    cta.className = "featured-cta";
    cta.textContent = "Ouvrir les liens d'écoute →";

    info.append(tag, title, artist, cta);
    card.append(coverBox, info);
    slot.append(glow, card);

    if (coverUrl) applyAmbientColor(glow, card, coverUrl);
    return slot;
}

function createReleaseGridCard(release) {
    const coverUrl = resolveImageUrl(release.coverUrl || release.cover_url || "");
    const slot = document.createElement("div");
    slot.className = "mml-card-slot";

    const glow = document.createElement("div");
    glow.className = "ambient-glow";

    const card = document.createElement("a");
    card.href = `/sortie?id=${encodeURIComponent(release.id || release._id || "")}`;
    card.className = "mml-card";

    if (coverUrl && colorCache[coverUrl]) {
        setSlotColors(glow, card, colorCache[coverUrl]);
    }

    const mediaBox = document.createElement("div");
    mediaBox.className = "mml-media-box";

    const img = document.createElement("img");
    img.src = coverUrl || DEFAULT_FALLBACK_IMG;
    img.alt = getReleaseCoverAlt(release);
    img.onerror = () => {
        img.src = DEFAULT_FALLBACK_IMG;
    };
    mediaBox.appendChild(img);

    const info = document.createElement("div");
    info.className = "mml-card-info";

    const titleEl = document.createElement("div");
    titleEl.className = "mml-card-title";
    titleEl.textContent = release.title || "Sans titre";

    const subEl = document.createElement("div");
    subEl.className = "mml-card-sub";
    subEl.textContent = release.artistName || release.artist_name || "Morgann Music";

    info.append(titleEl, subEl);
    card.append(mediaBox, info);
    slot.append(glow, card);

    if (coverUrl) applyAmbientColor(glow, card, coverUrl);
    return slot;
}

function createArtistPillCard(artist, count) {
    const photoUrl = resolveImageUrl(artist.photo || artist.photoUrl || artist.photo_url || "");
    const slot = document.createElement("div");
    slot.className = "mml-card-slot artist-slot";

    const glow = document.createElement("div");
    glow.className = "ambient-glow";

    const card = document.createElement("a");
    card.href = `/artiste?id=${encodeURIComponent(artist.id)}`;
    card.className = "artist-pill-card";

    if (photoUrl && colorCache[photoUrl]) {
        setSlotColors(glow, card, colorCache[photoUrl]);
    }

    const avatarBox = document.createElement("div");
    avatarBox.className = "artist-avatar-box";

    const img = document.createElement("img");
    img.src = photoUrl || DEFAULT_FALLBACK_IMG;
    img.alt = getArtistPhotoAlt(artist);
    img.onerror = () => {
        img.src = DEFAULT_FALLBACK_IMG;
    };
    avatarBox.appendChild(img);

    const info = document.createElement("div");
    info.className = "artist-pill-info";

    const nameEl = document.createElement("div");
    nameEl.className = "artist-pill-name";
    nameEl.textContent = artist.name || "Artiste";

    const countEl = document.createElement("div");
    countEl.className = "artist-pill-count";
    countEl.textContent = count > 0 ? `${count} sortie${count > 1 ? "s" : ""}` : "Artiste MMCP";

    info.append(nameEl, countEl);
    card.append(avatarBox, info);
    slot.append(glow, card);

    if (photoUrl) applyAmbientColor(glow, card, photoUrl);
    return slot;
}

function renderHomeData({ artists, releases }) {
    const featuredContainer = document.getElementById("featured-release-container");
    const sortiesContainer = document.getElementById("sorties-container");
    const artistesContainer = document.getElementById("artistes-container");
    const statsEl = document.getElementById("catalog-stats");
    const now = new Date();

    const publishedReleases = (releases || [])
        .filter(r => {
            const hasDirectStatus = r.status === "direct" || r.statut === "direct";
            const rawDate = r.release_date || r.releaseDate;
            const isPastDate = !rawDate || new Date(rawDate) <= now;
            return hasDirectStatus || isPastDate;
        })
        .sort((a, b) => {
            const dateA = new Date(a.release_date || a.releaseDate || 0);
            const dateB = new Date(b.release_date || b.releaseDate || 0);
            return dateB - dateA;
        });

    if (statsEl) {
        const nbArtists = (artists || []).length;
        const nbReleases = publishedReleases.length;
        statsEl.textContent = `${nbArtists} artiste${nbArtists > 1 ? "s" : ""} • ${nbReleases} sortie${nbReleases > 1 ? "s" : ""}`;
    }

    if (publishedReleases.length > 0) {
        if (featuredContainer) {
            featuredContainer.innerHTML = "";
            featuredContainer.appendChild(createFeaturedReleaseCard(publishedReleases[0]));
        }

        const nextFour = publishedReleases.slice(1, 5);
        if (sortiesContainer) {
            sortiesContainer.innerHTML = "";
            nextFour.forEach(release => {
                sortiesContainer.appendChild(createReleaseGridCard(release));
            });
        }
    }

    const releaseCountByArtist = {};
    publishedReleases.forEach(r => {
        const artistName = (r.artistName || r.artist_name || "").toLowerCase();
        const artistId = r.artistId ? String(r.artistId) : "";
        if (artistName) releaseCountByArtist[artistName] = (releaseCountByArtist[artistName] || 0) + 1;
        if (artistId) releaseCountByArtist[artistId] = (releaseCountByArtist[artistId] || 0) + 1;
    });

    const topArtists = [...(artists || [])]
        .sort((a, b) => {
            const countA = releaseCountByArtist[String(a.id)] || releaseCountByArtist[(a.name || "").toLowerCase()] || 0;
            const countB = releaseCountByArtist[String(b.id)] || releaseCountByArtist[(b.name || "").toLowerCase()] || 0;
            return countB - countA;
        })
        .slice(0, 5);

    if (artistesContainer && topArtists.length > 0) {
        artistesContainer.innerHTML = "";
        topArtists.forEach(artist => {
            const count = releaseCountByArtist[String(artist.id)] || releaseCountByArtist[(artist.name || "").toLowerCase()] || 0;
            artistesContainer.appendChild(createArtistPillCard(artist, count));
        });
    }
}

async function initMmlHome() {
    try {
        const cached = localStorage.getItem(CACHE_DATA_KEY);
        if (cached) {
            renderHomeData(JSON.parse(cached));
        }
    } catch (_) { }

    try {
        const [artistsRes, releasesRes] = await Promise.all([
            fetch(`${WORKER_URL}/api/artists`),
            fetch(`${WORKER_URL}/api/releases`)
        ]);

        if (!artistsRes.ok || !releasesRes.ok) return;

        const artistsJson = await artistsRes.json();
        const releasesJson = await releasesRes.json();

        const payload = {
            artists: artistsJson.artists || [],
            releases: releasesJson.releases || []
        };

        localStorage.setItem(CACHE_DATA_KEY, JSON.stringify(payload));
        renderHomeData(payload);
    } catch (err) {
        console.error("Erreur de chargement Morgann Music Link :", err);
    }
}

document.addEventListener("DOMContentLoaded", initMmlHome);