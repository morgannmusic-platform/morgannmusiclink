(() => {
    const root = document.documentElement;

    function setFromRgb(color) {
        if (!Array.isArray(color) || color.length < 3) return;
        const values = color.slice(0, 3).map(value => {
            const number = Number(value);
            return Number.isFinite(number) ? Math.max(0, Math.min(255, Math.round(number))) : 0;
        });
        const average = values.reduce((sum, value) => sum + value, 0) / 3;
        const [r, g, b] = values.map(value => Math.round(value * 0.82 + average * 0.18));
        const [lr, lg, lb] = [r, g, b].map(value => {
            const channel = value / 255;
            return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
        });
        const luminance = 0.2126 * lr + 0.7152 * lg + 0.0722 * lb;
        const useDarkText = (luminance + 0.05) / 0.05 >= 1.05 / (luminance + 0.05);
        const text = useDarkText ? "#12121a" : "#ffffff";
        const textRgb = useDarkText ? "18, 18, 26" : "255, 255, 255";
        const variables = {
            "--navbar-bg": `rgba(${r}, ${g}, ${b}, 0.88)`,
            "--navbar-scrolled": `rgba(${r}, ${g}, ${b}, 0.92)`,
            "--navbar-text": text,
            "--navbar-muted": `rgba(${textRgb}, 0.72)`,
            "--navbar-border": `rgba(${textRgb}, 0.16)`,
            "--navbar-field": `rgba(${textRgb}, 0.08)`,
            "--navbar-field-focus": `rgba(${textRgb}, 0.14)`,
            "--navbar-hover": `rgba(${textRgb}, 0.12)`
        };
        Object.entries(variables).forEach(([name, value]) => root.style.setProperty(name, value));
    }

    function setFromImage(url, allowProxy = true) {
        if (!url) return;
        const image = new Image();
        const useProxy = () => {
            if (!allowProxy || !/^https?:\/\//.test(url) || url.includes("/api/proxy-download")) return;
            setFromImage(`https://api.worker.mm-cp.uk/api/proxy-download?url=${encodeURIComponent(url)}`, false);
        };
        image.crossOrigin = "anonymous";
        image.onload = () => {
            try {
                const canvas = document.createElement("canvas");
                canvas.width = canvas.height = 24;
                const context = canvas.getContext("2d", { willReadFrequently: true });
                context.drawImage(image, 0, 0, 24, 24);
                const pixels = context.getImageData(0, 0, 24, 24).data;
                let r = 0, g = 0, b = 0, count = 0;
                for (let i = 0; i < pixels.length; i += 4) {
                    if (pixels[i + 3] < 128) continue;
                    r += pixels[i];
                    g += pixels[i + 1];
                    b += pixels[i + 2];
                    count++;
                }
                if (count) setFromRgb([r / count, g / count, b / count]);
            } catch (error) {
                useProxy();
            }
        };
        image.onerror = () => {
            if (allowProxy) useProxy();
            else console.warn("Image de pochette inaccessible :", url);
        };
        image.src = url;
    }

    window.MMNavbarColors = { setFromRgb, setFromImage };
})();

fetch("/navbar.html")
    .then((response) => response.text())
    .then((data) => {
        const navbarContainer = document.getElementById("navbar-container");
        if (!navbarContainer) return;
        navbarContainer.innerHTML = data;
        document.body.classList.add("has-global-navbar");
        import("/assets/js/liquid-glass.js")
            .then(({ initLiquidGlassForChromium }) => initLiquidGlassForChromium())
            .catch((err) => console.error("Erreur de chargement de liquid-glass:", err));

        const navbar = document.getElementById("navbar");
        const menuToggle = document.getElementById("menu-toggle");
        const navLinks = document.getElementById("nav-links");
        const searchInput = document.getElementById("global-search-input");
        const searchResults = document.getElementById("global-search-results");

        // Gestion du scroll
        if (navbar) {
            const onScroll = () => {
                navbar.classList.toggle("scrolled", window.scrollY > 30);
            };
            window.addEventListener("scroll", onScroll, { passive: true });
            onScroll();
        }

        // Menu mobile
        if (menuToggle && navLinks) {
            menuToggle.addEventListener("click", (e) => {
                e.stopPropagation();
                const isOpen = navLinks.classList.toggle("active");
                menuToggle.classList.toggle("open", isOpen);
                menuToggle.setAttribute("aria-expanded", isOpen);
            });
        }

        // Raccourci clavier '/' ou Cmd/Ctrl+K pour ouvrir la recherche
        document.addEventListener("keydown", (e) => {
            if (!searchInput) return;
            const tag = document.activeElement?.tagName;
            const isTyping = tag === "INPUT" || tag === "TEXTAREA" || document.activeElement?.isContentEditable;

            if ((e.key === "/" && !isTyping) || ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k")) {
                e.preventDefault();
                searchInput.focus();
            } else if (e.key === "Escape" && document.activeElement === searchInput) {
                searchInput.blur();
                if (searchResults) searchResults.classList.remove("active");
            }
        });

        // Fermeture menus et résultats au clic extérieur
        document.addEventListener("click", (e) => {
            if (navbar && !navbar.contains(e.target)) {
                if (navLinks?.classList.contains("active")) {
                    navLinks.classList.remove("active");
                    menuToggle?.classList.remove("open");
                    menuToggle?.setAttribute("aria-expanded", "false");
                }
                if (searchResults) {
                    searchResults.classList.remove("active");
                }
            }
        });

        // Chargement du moteur de recherche existant
        import("/assets/js/site-search.js")
            .then((module) => {
                module.initGlobalSiteFeatures();
            })
            .catch((err) => {
                console.error("Erreur de chargement de site-search.js:", err);
            });
    });