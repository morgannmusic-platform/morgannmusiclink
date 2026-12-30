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