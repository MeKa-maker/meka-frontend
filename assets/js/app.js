/* ============================================================
   MEKA RTG & STS
   FRONTEND V1.23.0 - PHOTOS ET OUTILLAGES DES COMPARTIMENTS

   Base : Frontend V1.7.8 fonctionnel
   Backend : Cloudflare Worker V1.7.9

   CONSULTATION PUBLIQUE
   - RTG / STS
   - Fonctions principales et support
   - Moteurs et composants techniques
   - Photos, documents et outillages
   - Recherche et formations

   ADMINISTRATION
   - Authentification et sessions
   - CREATE / UPDATE / DELETE types d'engins
   - CREATE / UPDATE / DELETE fonctions
   - GET / CREATE / UPDATE / DELETE moteurs
   - Journal d'activité
   - Déconnexion

   NOUVEAUTE V1.7.9
   - Suppression contrôlée des moteurs

   ============================================================ */

"use strict";

/* ============================================================
   1. CONFIGURATION
   ============================================================ */

const API_BASE =
    "https://meka-rtg-sts.kauljeancharles.workers.dev";

const contentArea =
    document.getElementById("contentArea");

const breadcrumb =
    document.getElementById("breadcrumb");

const adminModal =
    document.getElementById("adminModal");

const photoModal =
    document.getElementById("photoModal");

const adminBtn =
    document.getElementById("adminBtn");

let adminSessionToken = null;
let adminSessionExpiresAt = null;
let adminExpirationTimer = null;

let editingEngineId = null;
let activityRecords = [];

/* ============================================================
   2. UTILITAIRES
   ============================================================ */

function escapeHTML(value) {
    return String(value ?? "").replace(
        /[&<>"']/g,
        character => ({
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#39;"
        })[character]
    );
}

function positiveId(value) {
    const text = String(value ?? "");

    if (!/^[1-9]\d*$/.test(text)) {
        return null;
    }

    const id = Number(text);

    return Number.isSafeInteger(id)
        ? id
        : null;
}

function emptyMessage(
    message = "Aucune donnée disponible."
) {
    return `
        <div class="empty">
            <p>${escapeHTML(message)}</p>
        </div>
    `;
}

function createPanel(title, content) {
    return `
        <section class="panel">
            <h2>${escapeHTML(title)}</h2>
            ${content}
        </section>
    `;
}

function createLink(
    href,
    title,
    description = ""
) {
    return `
        <a
            class="tile"
            href="${escapeHTML(href)}"
        >
            <strong>${escapeHTML(title)}</strong>
            ${
                description
                    ? `<small>${escapeHTML(description)}</small>`
                    : ""
            }
        </a>
    `;
}

function updateBreadcrumb(items) {
    if (!breadcrumb) return;

    breadcrumb.innerHTML = items.map(
        ([label, href]) => {
            if (href) {
                return `
                    <a href="${escapeHTML(href)}">
                        ${escapeHTML(label)}
                    </a>
                `;
            }

            return `
                <span>${escapeHTML(label)}</span>
            `;
        }
    ).join(" / ");
}

function showMessage(
    message,
    type = "info",
    elementId = "adminMessage"
) {
    const element =
        document.getElementById(elementId);

    if (!element) {
        console.log(message);
        return;
    }

    element.textContent = message;
    element.className = `admin-message ${type}`;
}

function formatDate(value) {
    if (!value) return "Non renseignée";

    const text = String(value);

    const normalized = text.includes("T")
        ? text
        : text.replace(" ", "T") + "Z";

    const date = new Date(normalized);

    if (Number.isNaN(date.getTime())) {
        return text;
    }

    return date.toLocaleString("fr-FR", {
        dateStyle: "short",
        timeStyle: "medium",
        timeZone: "Africa/Abidjan"
    });
}

function renderError(error) {
    console.error("MEKA ERROR :", error);

    if (!contentArea) return;

    contentArea.innerHTML = `
        <section class="panel">
            <h2>Erreur</h2>

            <p class="error">
                ${escapeHTML(error.message)}
            </p>

            <a href="#/">
                Retour à l'accueil
            </a>
        </section>
    `;
}

/* ============================================================
   3. API PUBLIQUE
   ============================================================ */

async function apiGet(
    path,
    optional = false
) {
    try {
        const response = await fetch(
            API_BASE + path,
            {
                method: "GET",
                headers: {
                    Accept: "application/json"
                },
                cache: "no-store"
            }
        );

        if (!response.ok) {
            throw new Error(
                `Erreur API : ${response.status}`
            );
        }

        const result = await response.json();

        if (!Array.isArray(result)) {
            throw new Error(
                "Réponse API inattendue"
            );
        }

        return result;

    } catch (error) {
        if (optional) {
            console.warn(
                "MEKA OPTIONAL API :",
                path,
                error
            );

            return [];
        }

        throw error;
    }
}

/* ============================================================
   4. API ADMINISTRATEUR
   ============================================================ */

async function adminRequest(
    path,
    method = "GET",
    body = null
) {
    if (!adminSessionToken) {
        throw new Error(
            "Session administrateur requise"
        );
    }

    const headers = {
        Accept: "application/json",
        Authorization:
            `Bearer ${adminSessionToken}`
    };

    if (body !== null) {
        headers["Content-Type"] =
            "application/json";
    }

    const options = {
        method,
        headers,
        cache: "no-store"
    };

    if (body !== null) {
        options.body = JSON.stringify(body);
    }

    const response = await fetch(
        API_BASE + path,
        options
    );

    let result;

    try {
        result = await response.json();
    } catch {
        throw new Error(
            "Réponse du serveur invalide"
        );
    }

    if (!response.ok) {
        if (response.status === 401) {
            clearAdminSession();
        }

        const error = new Error(
            result.error ||
            result.message ||
            `Erreur HTTP ${response.status}`
        );

        error.status = response.status;
        error.details = result;

        throw error;
    }

    return result;
}

/* ============================================================
   5. SESSIONS ADMINISTRATEUR
   ============================================================ */

function adminSessionIsExpired() {
    if (
        !adminSessionToken ||
        !adminSessionExpiresAt
    ) {
        return true;
    }

    const expiration =
        Date.parse(adminSessionExpiresAt);

    return (
        !Number.isFinite(expiration) ||
        expiration <= Date.now()
    );
}

function updateAdminHeaderButton() {
    if (!adminBtn) return;

    const connected =
        Boolean(adminSessionToken) &&
        !adminSessionIsExpired();

    adminBtn.textContent = connected
        ? "Se déconnecter"
        : "Admin";

    adminBtn.setAttribute(
        "aria-label",
        connected
            ? "Se déconnecter de MEKA"
            : "Connexion administrateur"
    );
}

function clearAdminSession() {
    adminSessionToken = null;
    adminSessionExpiresAt = null;

    if (adminExpirationTimer) {
        clearTimeout(adminExpirationTimer);
        adminExpirationTimer = null;
    }

    updateAdminHeaderButton();
}

function scheduleAdminExpiration() {
    if (adminExpirationTimer) {
        clearTimeout(adminExpirationTimer);
    }

    if (adminSessionIsExpired()) {
        clearAdminSession();
        return;
    }

    const remaining =
        Date.parse(adminSessionExpiresAt) -
        Date.now();

    adminExpirationTimer = setTimeout(() => {
        clearAdminSession();

        if (location.hash.startsWith("#/admin")) {
            location.hash = "#/";
        }
    }, remaining);
}

async function verifyAdminSession() {
    if (adminSessionIsExpired()) {
        clearAdminSession();
        return false;
    }

    try {
        const result = await adminRequest(
            "/admin/session"
        );

        if (!result.authenticated) {
            clearAdminSession();
            return false;
        }

        adminSessionExpiresAt =
            result.expires_at;

        updateAdminHeaderButton();
        scheduleAdminExpiration();

        return true;

    } catch {
        clearAdminSession();
        return false;
    }
}

/* ============================================================
   6. CONNEXION ADMINISTRATEUR
   ============================================================ */

function openAdminLogin() {
    if (!adminModal) {
        alert(
            "Fenêtre administrateur introuvable."
        );
        return;
    }

    adminModal.innerHTML = `
        <form
            id="adminLoginForm"
            class="admin-login"
        >
            <h2>
                Espace administrateur
            </h2>

            <p>
                Connectez-vous pour accéder
                à l'administration MEKA.
            </p>

            <label for="adminPassword">
                Mot de passe
            </label>

            <input
                type="password"
                id="adminPassword"
                required
                autocomplete="current-password"
            >

            <p
                id="adminLoginError"
                role="alert"
            ></p>

            <div class="admin-login-actions">
                <button
                    type="submit"
                    class="admin-button"
                >
                    Se connecter
                </button>

                <button
                    type="button"
                    id="cancelAdminLogin"
                >
                    Annuler
                </button>
            </div>
        </form>
    `;

    if (!adminModal.open) {
        adminModal.showModal();
    }

    document.getElementById(
        "cancelAdminLogin"
    ).addEventListener("click", () => {
        adminModal.close();
    });

    document.getElementById(
        "adminLoginForm"
    ).addEventListener(
        "submit",
        async event => {
            event.preventDefault();

            const password =
                document.getElementById(
                    "adminPassword"
                ).value;

            const errorBox =
                document.getElementById(
                    "adminLoginError"
                );

            errorBox.textContent = "";

            try {
                const response = await fetch(
                    API_BASE + "/admin/login",
                    {
                        method: "POST",
                        headers: {
                            "Content-Type":
                                "application/json"
                        },
                        body: JSON.stringify({
                            password
                        })
                    }
                );

                const result =
                    await response.json();

                if (
                    !response.ok ||
                    !result.success
                ) {
                    throw new Error(
                        result.error ||
                        "Connexion refusée"
                    );
                }

                adminSessionToken =
                    result.token;

                adminSessionExpiresAt =
                    result.expires_at;

                scheduleAdminExpiration();
                updateAdminHeaderButton();

                adminModal.close();

                location.hash = "#/admin";

                await renderRoute();

            } catch (error) {
                errorBox.textContent =
                    error.message;
            }
        }
    );
}

/* ============================================================
   7. DECONNEXION
   ============================================================ */

async function logoutAdmin() {
    if (adminSessionToken) {
        try {
            await adminRequest(
                "/admin/logout",
                "POST"
            );
        } catch (error) {
            console.warn(
                "Déconnexion serveur :",
                error
            );
        }
    }

    clearAdminSession();

    location.hash = "#/";

    await renderRoute();
}

/* ============================================================
   8. ACCUEIL
   ============================================================ */

function showHome() {
    updateBreadcrumb([
        ["Accueil"]
    ]);

    contentArea.innerHTML = `
        <section class="hero">
            <h1>MEKA RTG & STS</h1>

            <p class="muted">
                Base de connaissances techniques
            </p>
        </section>

        <section class="home-grid">
            <a
                href="#/category/RTG"
                class="hero-card rtg"
            >
                <strong>RTG</strong>
                <span>Rubber Tyred Gantry</span>
            </a>

            <a
                href="#/category/STS"
                class="hero-card sts"
            >
                <strong>STS</strong>
                <span>Ship To Shore</span>
            </a>
        </section>
    `;
}

/* ============================================================
   9. CATEGORIES
   ============================================================ */

async function loadCategory(category) {
    if (!["RTG", "STS"].includes(category)) {
        throw new Error("Catégorie inconnue");
    }

    const engines =
        await apiGet("/engines");

    const filtered = engines.filter(
        engine => engine.category === category
    );

    updateBreadcrumb([
        ["Accueil", "#/"],
        [category]
    ]);

    contentArea.innerHTML = createPanel(
        `Types d'engins ${category}`,
        filtered.length
            ? `
                <div class="grid">
                    ${filtered.map(
                        engine => createLink(
                            `#/engine/${engine.id}`,
                            engine.name,
                            engine.manufacturer || ""
                        )
                    ).join("")}
                </div>
            `
            : emptyMessage()
    );
}

/* ============================================================
   10. TYPES D'ENGINS
   ============================================================ */

async function loadEngine(engineId) {
    const [engines, functions] =
        await Promise.all([
            apiGet("/engines"),
            apiGet("/functions")
        ]);

    const engine = engines.find(
        item => Number(item.id) === engineId
    );

    if (!engine) {
        throw new Error(
            "Type d'engin introuvable"
        );
    }

    const related = functions.filter(
        item =>
            Number(item.engine_type_id) ===
            engineId
    );

    const primary = related.filter(
        item => item.function_type === "PRIMARY"
    );

    const support = related.filter(
        item => item.function_type === "SUPPORT"
    );

    updateBreadcrumb([
        ["Accueil", "#/"],
        [
            engine.category,
            `#/category/${engine.category}`
        ],
        [engine.name]
    ]);

    function renderFunctions(items) {
        if (!items.length) {
            return emptyMessage();
        }

        return `
            <div class="grid">
                ${items.map(
                    item => createLink(
                        `#/function/${item.id}`,
                        item.name,
                        item.description || ""
                    )
                ).join("")}
            </div>
        `;
    }

    contentArea.innerHTML = `
        <h1>${escapeHTML(engine.name)}</h1>

        <p>
            Fabricant :
            ${escapeHTML(
                engine.manufacturer ||
                "Non renseigné"
            )}
        </p>

        ${createPanel(
            "Fonctions principales",
            renderFunctions(primary)
        )}

        ${createPanel(
            "Fonctions support",
            renderFunctions(support)
        )}
    `;
}

/* ============================================================
   11. FONCTIONS TECHNIQUES
   ============================================================ */

async function loadFunction(functionId) {
    const functions =
        await apiGet("/functions");

    const current = functions.find(
        item => Number(item.id) === functionId
    );

    if (!current) {
        throw new Error(
            "Fonction introuvable"
        );
    }

    updateBreadcrumb([
        ["Accueil", "#/"],
        [
            current.engine_name || "Engin",
            `#/engine/${current.engine_type_id}`
        ],
        [current.name]
    ]);

    if (current.function_type === "SUPPORT") {
        await loadSupportFunction(current);
        return;
    }

    await loadPrimaryFunction(current);
}

async function loadPrimaryFunction(current) {
    const id = current.id;

    const [
        motors,
        sensors,
        limitSwitches,
        documents
    ] = await Promise.all([
        apiGet(
            `/motors?function_id=${id}`,
            true
        ),
        apiGet(
            `/function-sensors?function_id=${id}`,
            true
        ),
        apiGet(
            `/function-limit-switches?function_id=${id}`,
            true
        ),
        apiGet(
            `/documents?function_id=${id}`,
            true
        )
    ]);

    function cards(items, type) {
        if (!items.length) {
            return emptyMessage();
        }

        return `
            <div class="grid">
                ${items.map(
                    item => createLink(
                        type === "motor"
                            ? `#/motor/${item.id}`
                            : `#/component/${type}/${item.id}`,
                        item.name,
                        item.description || ""
                    )
                ).join("")}
            </div>
        `;
    }

    contentArea.innerHTML = `
        <h1>${escapeHTML(current.name)}</h1>

        <p>
            ${escapeHTML(
                current.description || ""
            )}
        </p>

        ${createPanel(
            "Moteurs",
            cards(motors, "motor")
        )}

        ${createPanel(
            "Capteurs",
            cards(sensors, "FUNCTION_SENSOR")
        )}

        ${createPanel(
            "Limit switch",
            cards(
                limitSwitches,
                "FUNCTION_LIMIT_SWITCH"
            )
        )}

        ${createPanel(
            "Documents",
            renderDocuments(documents)
        )}
    `;
}

/* ============================================================
   12. FONCTIONS SUPPORT
   ============================================================ */

async function loadSupportFunction(current) {
    const equipments = await apiGet(
        `/support-equipments?function_id=${current.id}`,
        true
    );

    contentArea.innerHTML = `
        <h1>${escapeHTML(current.name)}</h1>

        <p>
            ${escapeHTML(
                current.description || ""
            )}
        </p>

        ${createPanel(
            "Équipements support",
            equipments.length
                ? `
                    <div class="grid">
                        ${equipments.map(
                            item => createLink(
                                `#/support-equipment/${item.id}`,
                                item.name,
                                item.description || ""
                            )
                        ).join("")}
                    </div>
                `
                : emptyMessage()
        )}
    `;
}

/* ============================================================
   13. FICHE MOTEUR PUBLIQUE
   ============================================================ */

async function loadMotor(motorId) {
    const [
        encoders,
        sensors,
        limitSwitches,
        compartments,
        photos,
        tools
    ] = await Promise.all([
        apiGet(
            `/encoders?motor_id=${motorId}`,
            true
        ),
        apiGet(
            `/motor-sensors?motor_id=${motorId}`,
            true
        ),
        apiGet(
            `/motor-limit-switches?motor_id=${motorId}`,
            true
        ),
        apiGet(
            `/motor-compartments?motor_id=${motorId}`,
            true
        ),
        loadComponentPhotos(
            "MOTOR",
            motorId
        ),
        loadComponentTools(
            "MOTOR",
            motorId
        )
    ]);

    updateBreadcrumb([
        ["Accueil", "#/"],
        ["Moteur"]
    ]);

    function renderComponents(items, type) {
        if (!items.length) {
            return emptyMessage();
        }

        return `
            <div class="grid">
                ${items.map(
                    item => createLink(
                        `#/component/${type}/${item.id}`,
                        item.name,
                        item.description || ""
                    )
                ).join("")}
            </div>
        `;
    }

    contentArea.innerHTML = `
        <h1>Fiche moteur</h1>

        ${createPanel(
            "Codeurs",
            renderComponents(
                encoders,
                "ENCODER"
            )
        )}

        ${createPanel(
            "Capteurs moteur",
            renderComponents(
                sensors,
                "MOTOR_SENSOR"
            )
        )}

        ${createPanel(
            "Limit switch moteur",
            renderComponents(
                limitSwitches,
                "MOTOR_LIMIT_SWITCH"
            )
        )}

        ${createPanel(
            "Compartiments moteur",
            renderComponents(
                compartments,
                "MOTOR_COMPARTMENT"
            )
        )}

        ${createPanel(
            "Photos",
            renderPhotos(photos)
        )}

        ${createPanel(
            "Outillages",
            renderTools(tools)
        )}
    `;
}

/* ============================================================
   14. COMPOSANTS TECHNIQUES
   ============================================================ */

async function loadComponent(
    type,
    componentId
) {
    const [photos, tools] =
        await Promise.all([
            loadComponentPhotos(
                type,
                componentId
            ),
            loadComponentTools(
                type,
                componentId
            )
        ]);

    updateBreadcrumb([
        ["Accueil", "#/"],
        ["Composant technique"]
    ]);

    contentArea.innerHTML = `
        <h1>Composant technique</h1>

        <p>
            Type : ${escapeHTML(type)}
        </p>

        <p>
            Identifiant :
            ${escapeHTML(componentId)}
        </p>

        ${createPanel(
            "Photos",
            renderPhotos(photos)
        )}

        ${createPanel(
            "Outillages",
            renderTools(tools)
        )}
    `;
}

/* ============================================================
   15. EQUIPEMENTS SUPPORT
   ============================================================ */

async function loadSupportEquipment(
    equipmentId
) {
    const [
        photos,
        tools,
        documents
    ] = await Promise.all([
        loadComponentPhotos(
            "SUPPORT_EQUIPMENT",
            equipmentId
        ),
        loadComponentTools(
            "SUPPORT_EQUIPMENT",
            equipmentId
        ),
        apiGet(
            `/support-equipment-documents?equipment_id=${equipmentId}`,
            true
        )
    ]);

    updateBreadcrumb([
        ["Accueil", "#/"],
        ["Équipement support"]
    ]);

    contentArea.innerHTML = `
        <h1>Équipement support</h1>

        ${createPanel(
            "Photos",
            renderPhotos(photos)
        )}

        ${createPanel(
            "Documents",
            renderDocuments(documents)
        )}

        ${createPanel(
            "Outillages",
            renderTools(tools)
        )}
    `;
}

/* ============================================================
   16. PHOTOS
   ============================================================ */

async function loadComponentPhotos(type, id) {
    return apiGet(
        `/photos?component_type=${encodeURIComponent(type)}` +
        `&component_id=${id}`,
        true
    );
}

function renderPhotos(photos) {
    if (!photos.length) {
        return emptyMessage(
            "Aucune photo disponible."
        );
    }

    return `
        <div class="photos">
            ${photos.map(photo => {
                const path =
                    photo.file_path ||
                    photo.url ||
                    photo.photo_path ||
                    "";

                const title =
                    photo.title ||
                    photo.caption ||
                    photo.name ||
                    "Photo technique";

                return `
                    <button
                        type="button"
                        class="photo-button"
                        data-photo="${escapeHTML(path)}"
                        data-caption="${escapeHTML(title)}"
                    >
                        <img
                            src="${escapeHTML(path)}"
                            alt="${escapeHTML(title)}"
                            loading="lazy"
                        >
                    </button>
                `;
            }).join("")}
        </div>
    `;
}

/* ============================================================
   17. DOCUMENTS
   ============================================================ */

function renderDocuments(documents) {
    if (!documents.length) {
        return emptyMessage(
            "Aucun document disponible."
        );
    }

    return `
        <div class="grid">
            ${documents.map(item => `
                <a
                    class="tile"
                    href="${escapeHTML(
                        item.file_path || ""
                    )}"
                    target="_blank"
                    rel="noopener noreferrer"
                >
                    <strong>
                        ${escapeHTML(item.title)}
                    </strong>

                    <small>
                        ${escapeHTML(
                            item.document_type || ""
                        )}
                    </small>
                </a>
            `).join("")}
        </div>
    `;
}

/* ============================================================
   18. OUTILLAGES
   ============================================================ */

async function loadComponentTools(type, id) {
    return apiGet(
        `/tools?component_type=${encodeURIComponent(type)}` +
        `&component_id=${id}`,
        true
    );
}

function renderTools(tools) {
    if (!tools.length) {
        return emptyMessage(
            "Aucun outillage renseigné."
        );
    }

    return `
        <div class="grid">
            ${tools.map(tool => `
                <article class="tile">
                    <strong>
                        ${escapeHTML(
                            tool.name || "Outillage"
                        )}
                    </strong>

                    <p>
                        ${escapeHTML(
                            tool.description || ""
                        )}
                    </p>
                </article>
            `).join("")}
        </div>
    `;
}

/* ============================================================
   19. TABLEAU DE BORD ADMINISTRATEUR
   ============================================================ */

async function showAdminDashboard() {
    if (!await verifyAdminSession()) {
        location.hash = "#/";
        openAdminLogin();
        return;
    }

    updateBreadcrumb([
        ["Accueil", "#/"],
        ["Espace administrateur"]
    ]);

    contentArea.innerHTML = `
        <h1>Espace administrateur</h1>

        <p>
            Gestion des données techniques MEKA.
        </p>

        <div class="grid">
            ${createLink(
                "#/admin/engines",
                "Types d'engins",
                "Ajouter, modifier et supprimer les types d'engins."
            )}

            ${createLink(
                "#/admin/activity",
                "Journal d'activité",
                "Consulter les opérations administrateur."
            )}
        </div>

        <div class="admin-login-actions">
            <button
                type="button"
                id="dashboardLogout"
                class="admin-button"
            >
                Se déconnecter
            </button>
        </div>
    `;

    document.getElementById(
        "dashboardLogout"
    ).addEventListener(
        "click",
        logoutAdmin
    );
}

/* ============================================================
   20. ADMINISTRATION DES TYPES D'ENGINS
   ============================================================ */

async function showAdminEngines() {
    if (!await verifyAdminSession()) {
        location.hash = "#/";
        openAdminLogin();
        return;
    }

    const engines =
        await apiGet("/engines");

    updateBreadcrumb([
        ["Accueil", "#/"],
        ["Administration", "#/admin"],
        ["Types d'engins"]
    ]);

    contentArea.innerHTML = `
        <h1>
            Administration des types d'engins
        </h1>

        <div class="admin-login-actions">
            <button
                type="button"
                id="addEngineBtn"
                class="admin-button"
            >
                Ajouter un type d'engin
            </button>
        </div>

        <div
            id="adminMessage"
            role="status"
        ></div>

        <div class="list-container">
            ${engines.map(engine => `
                <article class="component">
                    <h3>
                        ${escapeHTML(engine.name)}
                    </h3>

                    <p>
                        Catégorie :
                        ${escapeHTML(engine.category)}
                    </p>

                    <p>
                        Fabricant :
                        ${escapeHTML(
                            engine.manufacturer || ""
                        )}
                    </p>

                    <div class="engine-actions">
                        <button
                            type="button"
                            class="admin-button"
                            data-edit-engine="${engine.id}"
                        >
                            Modifier
                        </button>

                        <a
                            class="admin-button"
                            href="#/admin/engines/${engine.id}/functions"
                        >
                            Fonctions
                        </a>

                        <button
                            type="button"
                            class="delete-engine-button"
                            data-delete-engine="${engine.id}"
                        >
                            Supprimer
                        </button>
                    </div>
                </article>
            `).join("")}
        </div>

        <div id="engineFormContainer"></div>
    `;

    document.getElementById(
        "addEngineBtn"
    ).addEventListener("click", () => {
        showEngineForm();
    });

    contentArea.querySelectorAll(
        "[data-edit-engine]"
    ).forEach(button => {
        button.addEventListener(
            "click",
            () => {
                const engine = engines.find(
                    item =>
                        Number(item.id) ===
                        Number(
                            button.dataset.editEngine
                        )
                );

                if (engine) {
                    showEngineForm(engine);
                }
            }
        );
    });

    contentArea.querySelectorAll(
        "[data-delete-engine]"
    ).forEach(button => {
        button.addEventListener(
            "click",
            async () => {
                const engine = engines.find(
                    item =>
                        Number(item.id) ===
                        Number(
                            button.dataset.deleteEngine
                        )
                );

                if (engine) {
                    await deleteEngine(engine);
                }
            }
        );
    });
}

/* ============================================================
   21. FORMULAIRE TYPES D'ENGINS
   ============================================================ */

function showEngineForm(engine = null) {
    editingEngineId = engine
        ? Number(engine.id)
        : null;

    const container =
        document.getElementById(
            "engineFormContainer"
        );

    if (!container) return;

    container.innerHTML = `
        <section class="panel">
            <h2>
                ${
                    engine
                        ? "Modifier un type d'engin"
                        : "Ajouter un type d'engin"
                }
            </h2>

            <form id="adminEngineForm">
                <label for="engineCategory">
                    Catégorie
                </label>

                <select
                    id="engineCategory"
                    required
                >
                    <option value="RTG">RTG</option>
                    <option value="STS">STS</option>
                </select>

                <label for="engineName">
                    Nom
                </label>

                <input
                    id="engineName"
                    type="text"
                    maxlength="120"
                    required
                >

                <label for="engineManufacturer">
                    Fabricant
                </label>

                <input
                    id="engineManufacturer"
                    type="text"
                    maxlength="150"
                >

                <label for="engineArrivalYear">
                    Année d'arrivée
                </label>

                <input
                    id="engineArrivalYear"
                    type="number"
                    min="1900"
                    max="2200"
                >

                <label for="engineDescription">
                    Description
                </label>

                <textarea
                    id="engineDescription"
                    maxlength="5000"
                ></textarea>

                <div class="admin-login-actions">
                    <button
                        type="submit"
                        class="admin-button"
                    >
                        Enregistrer
                    </button>

                    <button
                        type="button"
                        id="cancelEngineForm"
                    >
                        Annuler
                    </button>
                </div>
            </form>
        </section>
    `;

    const fields = {
        engineCategory:
            engine?.category || "RTG",

        engineName:
            engine?.name || "",

        engineManufacturer:
            engine?.manufacturer || "",

        engineArrivalYear:
            engine?.arrival_year || "",

        engineDescription:
            engine?.description || ""
    };

    for (
        const [id, value]
        of Object.entries(fields)
    ) {
        document.getElementById(id).value =
            value;
    }

    document.getElementById(
        "cancelEngineForm"
    ).addEventListener("click", () => {
        container.innerHTML = "";
        editingEngineId = null;
    });

    document.getElementById(
        "adminEngineForm"
    ).addEventListener(
        "submit",
        saveEngine
    );
}

/* ============================================================
   22. CREATE / UPDATE TYPES D'ENGINS
   ============================================================ */

async function saveEngine(event) {
    event.preventDefault();

    const body = {
        category:
            document.getElementById(
                "engineCategory"
            ).value,

        name:
            document.getElementById(
                "engineName"
            ).value.trim(),

        manufacturer:
            document.getElementById(
                "engineManufacturer"
            ).value.trim(),

        arrival_year:
            document.getElementById(
                "engineArrivalYear"
            ).value || null,

        description:
            document.getElementById(
                "engineDescription"
            ).value.trim()
    };

    const isUpdate =
        editingEngineId !== null;

    const path = isUpdate
        ? `/admin/engines/${editingEngineId}`
        : "/admin/engines";

    try {
        const result = await adminRequest(
            path,
            isUpdate ? "PUT" : "POST",
            body
        );

        if (!result.success) {
            throw new Error(
                result.error ||
                "Enregistrement impossible"
            );
        }

        editingEngineId = null;

        await showAdminEngines();

        showMessage(
            isUpdate
                ? "Type d'engin modifié avec succès."
                : "Type d'engin ajouté avec succès.",
            "success"
        );

    } catch (error) {
        showMessage(
            error.message,
            "error"
        );
    }
}

/* ============================================================
   23. DELETE TYPES D'ENGINS
   ============================================================ */

async function deleteEngine(engine) {
    const id = positiveId(engine.id);

    if (!id) return;

    const confirmed = window.confirm(
        "SUPPRESSION D'UN TYPE D'ENGIN\n\n" +
        "Engin : " +
        engine.name + "\n\n" +
        "Cette opération supprimera définitivement " +
        "le type d'engin si aucune donnée technique " +
        "protégée n'y est associée.\n\n" +
        "Confirmer la suppression ?"
    );

    if (!confirmed) return;

    try {
        const result = await adminRequest(
            `/admin/engines/${id}`,
            "DELETE"
        );

        if (!result.success) {
            throw new Error(
                result.error ||
                "Suppression impossible"
            );
        }

        await showAdminEngines();

        showMessage(
            `Le type d'engin "${engine.name}" ` +
            `a été supprimé avec succès.`,
            "success"
        );

    } catch (error) {
        showMessage(
            error.message,
            "error"
        );
    }
}

/* ============================================================
   24. ADMINISTRATION DES FONCTIONS
   ============================================================ */

async function showAdminFunctions(engineId) {
    if (!await verifyAdminSession()) {
        location.hash = "#/";
        openAdminLogin();
        return;
    }

    const result = await adminRequest(
        `/admin/engines/${engineId}/functions`
    );

    if (
        !result.success ||
        !Array.isArray(result.functions)
    ) {
        throw new Error(
            "Impossible de charger les fonctions"
        );
    }

    const engine = result.engine;
    const functions = result.functions;

    updateBreadcrumb([
        ["Accueil", "#/"],
        ["Administration", "#/admin"],
        ["Types d'engins", "#/admin/engines"],
        [`Fonctions de ${engine.name}`]
    ]);

    function renderSection(type, title) {
        const items = functions.filter(
            item => item.function_type === type
        );

        if (!items.length) {
            return createPanel(
                title,
                emptyMessage()
            );
        }

        return createPanel(
            title,
            `
                <div class="list-container">
                    ${items.map(item => `
                        <article
                            class="component admin-function-card"
                        >
                            <div>
                                <h3>
                                    ${escapeHTML(item.name)}
                                </h3>

                                <p>
                                    ${escapeHTML(
                                        item.description ||
                                        "Aucune description"
                                    )}
                                </p>

                                <small>
                                    Ordre :
                                    ${escapeHTML(
                                        item.display_order
                                    )}
                                </small>
                            </div>

                            <div class="engine-actions">
                                ${
                                    type === "PRIMARY"
                                        ? `
                                            <a
                                                class="admin-button"
                                                href="#/admin/functions/${item.id}/motors"
                                            >
                                                Moteurs
                                            </a>
                                        `
                                        : ""
                                }

                                  ${type === "SUPPORT" ? `<a class="admin-button" href="#/admin/functions/${item.id}/support-equipments">Équipements support</a>` : ""}
                                  ${type === "PRIMARY" ? `<a class="admin-button" href="#/admin/functions/${item.id}/sensors">Capteurs de fonction</a>` : ""}
                                  ${type === "PRIMARY" ? `<a class="admin-button" href="#/admin/functions/${item.id}/limit-switches">Fins de course de fonction</a>` : ""}
                                  ${type === "PRIMARY" ? `<a class="admin-button" href="#/admin/functions/${item.id}/documents">Documents</a>` : ""}
                                <button
                                    type="button"
                                    class="admin-button"
                                    data-edit-function="${item.id}"
                                >
                                    Modifier
                                </button>

                                <button
                                    type="button"
                                    class="delete-engine-button"
                                    data-delete-function="${item.id}"
                                >
                                    Supprimer
                                </button>
                            </div>
                        </article>
                    `).join("")}
                </div>
            `
        );
    }

    contentArea.innerHTML = `
        <h1>Gérer les fonctions</h1>

        <p>
            <strong>
                ${escapeHTML(engine.name)}
            </strong>

            (${escapeHTML(engine.category)})
        </p>

        <div class="admin-functions-toolbar">
            <button
                type="button"
                id="addFunctionBtn"
                class="admin-button"
            >
                Ajouter une fonction
            </button>

            <a
                href="#/admin/engines"
                class="tile"
            >
                Retour aux types d'engins
            </a>
        </div>

        <p
            id="functionMessage"
            role="status"
            aria-live="polite"
        ></p>

        <div id="functionFormContainer"></div>

        ${renderSection(
            "PRIMARY",
            "Fonctions principales"
        )}

        ${renderSection(
            "SUPPORT",
            "Fonctions support"
        )}
    `;

    document.getElementById(
        "addFunctionBtn"
    ).addEventListener("click", () => {
        showFunctionForm(engineId);
    });

    contentArea.querySelectorAll(
        "[data-edit-function]"
    ).forEach(button => {
        button.addEventListener(
            "click",
            () => {
                const functionId = positiveId(
                    button.dataset.editFunction
                );

                const selectedFunction =
                    functions.find(
                        item =>
                            Number(item.id) ===
                            functionId
                    );

                if (selectedFunction) {
                    showFunctionForm(
                        engineId,
                        selectedFunction
                    );
                }
            }
        );
    });

    contentArea.querySelectorAll(
        "[data-delete-function]"
    ).forEach(button => {
        button.addEventListener(
            "click",
            async () => {
                const functionId = positiveId(
                    button.dataset.deleteFunction
                );

                if (!functionId) return;

                const selectedFunction =
                    functions.find(
                        item =>
                            Number(item.id) ===
                            functionId
                    );

                if (!selectedFunction) return;

                await deleteAdminFunction(
                    engineId,
                    selectedFunction
                );
            }
        );
    });
}

/* ============================================================
   25. FORMULAIRE CREATE / UPDATE FONCTION
   ============================================================ */

function showFunctionForm(
    engineId,
    existing = null
) {
    const container =
        document.getElementById(
            "functionFormContainer"
        );

    if (!container) return;

    container.innerHTML = `
        <section class="panel">
            <h2>
                ${
                    existing
                        ? "Modifier la fonction"
                        : "Ajouter une fonction"
                }
            </h2>

            <form
                id="adminFunctionForm"
                class="admin-function-form"
            >
                <label for="functionName">
                    Nom de la fonction
                </label>

                <input
                    id="functionName"
                    type="text"
                    maxlength="120"
                    required
                >

                <label for="functionType">
                    Type de fonction
                </label>

                <select
                    id="functionType"
                    required
                >
                    <option value="PRIMARY">
                        Fonction principale
                    </option>

                    <option value="SUPPORT">
                        Fonction support
                    </option>
                </select>

                <label for="functionOrder">
                    Ordre d'affichage
                </label>

                <input
                    id="functionOrder"
                    type="number"
                    min="0"
                    max="100000"
                    required
                >

                <label for="functionDescription">
                    Description
                </label>

                <textarea
                    id="functionDescription"
                    maxlength="5000"
                ></textarea>

                <div class="admin-functions-toolbar">
                    <button
                        type="submit"
                        class="admin-button"
                    >
                        Enregistrer
                    </button>

                    <button
                        type="button"
                        id="cancelFunctionForm"
                    >
                        Annuler
                    </button>
                </div>

                <p
                    id="functionFormError"
                    class="error"
                    role="alert"
                    hidden
                ></p>
            </form>
        </section>
    `;

    const nameInput =
        document.getElementById(
            "functionName"
        );

    const typeInput =
        document.getElementById(
            "functionType"
        );

    const orderInput =
        document.getElementById(
            "functionOrder"
        );

    const descriptionInput =
        document.getElementById(
            "functionDescription"
        );

    nameInput.value =
        existing?.name || "";

    typeInput.value =
        existing?.function_type || "PRIMARY";

    orderInput.value =
        existing?.display_order ?? 0;

    descriptionInput.value =
        existing?.description || "";

    document.getElementById(
        "cancelFunctionForm"
    ).addEventListener("click", () => {
        container.innerHTML = "";
    });

    document.getElementById(
        "adminFunctionForm"
    ).addEventListener(
        "submit",
        async event => {
            event.preventDefault();

            const submitButton =
                event.currentTarget.querySelector(
                    'button[type="submit"]'
                );

            const errorBox =
                document.getElementById(
                    "functionFormError"
                );

            errorBox.hidden = true;
            errorBox.textContent = "";

            const name =
                nameInput.value.trim();

            const orderText =
                orderInput.value;

            const displayOrder =
                Number(orderText);

            if (
                !name ||
                orderText === "" ||
                !Number.isSafeInteger(displayOrder) ||
                displayOrder < 0 ||
                displayOrder > 100000
            ) {
                errorBox.textContent =
                    "Vérifie le nom et l'ordre d'affichage.";

                errorBox.hidden = false;
                return;
            }

            const body = {
                name,
                function_type:
                    typeInput.value,

                display_order:
                    displayOrder,

                description:
                    descriptionInput.value.trim()
            };

            const isUpdate =
                Boolean(existing);

            const path = isUpdate
                ? `/admin/functions/${existing.id}`
                : `/admin/engines/${engineId}/functions`;

            submitButton.disabled = true;

            try {
                const result = await adminRequest(
                    path,
                    isUpdate ? "PUT" : "POST",
                    body
                );

                if (!result.success) {
                    throw new Error(
                        result.error ||
                        "Enregistrement non confirmé"
                    );
                }

                await showAdminFunctions(
                    engineId
                );

                showMessage(
                    isUpdate
                        ? "Fonction modifiée avec succès."
                        : "Fonction ajoutée avec succès.",
                    "success",
                    "functionMessage"
                );

            } catch (error) {
                errorBox.textContent =
                    error.message;

                errorBox.hidden = false;
                submitButton.disabled = false;
            }
        }
    );

    container.scrollIntoView({
        behavior: "smooth",
        block: "nearest"
    });
}

/* ============================================================
   26. DELETE INDIVIDUEL DES FONCTIONS
   ============================================================ */

async function deleteAdminFunction(
    engineId,
    selectedFunction
) {
    const functionId =
        positiveId(selectedFunction.id);

    if (!functionId) return;

    const confirmed = window.confirm(
        "SUPPRESSION D'UNE FONCTION\n\n" +
        "Fonction : " +
        selectedFunction.name + "\n\n" +
        "Cette opération supprimera définitivement " +
        "la fonction si elle ne possède aucune " +
        "donnée technique associée.\n\n" +
        "L'opération sera enregistrée dans " +
        "le journal d'activité.\n\n" +
        "Confirmer la suppression ?"
    );

    if (!confirmed) return;

    try {
        const result = await adminRequest(
            `/admin/functions/${functionId}`,
            "DELETE"
        );

        if (!result.success) {
            throw new Error(
                result.error ||
                "Suppression non confirmée"
            );
        }

        await showAdminFunctions(engineId);

        showMessage(
            `La fonction "${selectedFunction.name}" ` +
            `a été supprimée avec succès.`,
            "success",
            "functionMessage"
        );

    } catch (error) {
        console.error(
            "MEKA FUNCTION DELETE ERROR :",
            error
        );

        showMessage(
            error.message,
            "error",
            "functionMessage"
        );
    }
}

/* ============================================================
   27. ADMINISTRATION DES MOTEURS
   V1.7.9

   GET    /admin/functions/:id/motors
   POST   /admin/functions/:id/motors
   PUT    /admin/motors/:id
   DELETE /admin/motors/:id

   ============================================================ */

async function showAdminMotors(functionId) {
    if (!await verifyAdminSession()) {
        location.hash = "#/";
        openAdminLogin();
        return;
    }

    const result = await adminRequest(
        `/admin/functions/${functionId}/motors`
    );

    if (
        !result.success ||
        !Array.isArray(result.motors) ||
        !result.function
    ) {
        throw new Error(
            "Impossible de charger les moteurs"
        );
    }

    const technicalFunction = result.function;
    const motors = result.motors;

    const engineId =
        positiveId(technicalFunction.engine_type_id);

    updateBreadcrumb([
        ["Accueil", "#/"],
        ["Administration", "#/admin"],
        ["Types d'engins", "#/admin/engines"],
        [
            "Fonctions",
            `#/admin/engines/${engineId}/functions`
        ],
        [
            `Moteurs de ${technicalFunction.name}`
        ]
    ]);

    /* =====================================================
       LISTE DES MOTEURS
       ===================================================== */

    const motorCards = motors.length
        ? `
            <div class="list-container">
                ${motors.map(motor => `
                    <article class="component">
                        <h3>
                            ${escapeHTML(motor.name)}
                        </h3>

                        <p>
                            ${escapeHTML(
                                motor.description ||
                                "Aucune description"
                            )}
                        </p>

                        <p>
                            <small>
                                Identifiant moteur :
                                ${escapeHTML(motor.id)}
                            </small>
                        </p>

                        <div class="engine-actions">
                            <button
                                type="button"
                                class="admin-button"
                                data-edit-motor="${motor.id}"
                            >
                                Modifier
                            </button>

                            <a
                                class="admin-button"
                                href="#/motor/${motor.id}"
                            >
                                Consulter la fiche
                            </a>

                            <a class="admin-button" href="#/admin/motors/${motor.id}/encoders">Codeurs</a>
                            <a class="admin-button" href="#/admin/motors/${motor.id}/motor-sensors">Capteurs moteurs</a>
                            <a class="admin-button" href="#/admin/motors/${motor.id}/motor-limit-switches">Fins de course moteurs</a>
                            <a class="admin-button" href="#/admin/motors/${motor.id}/compartments">Compartiments moteurs</a>
                            <a class="admin-button" href="#/admin/motors/${motor.id}/documents">Documents</a>
                            <button
                                type="button"
                                class="delete-engine-button"
                                data-delete-motor="${motor.id}"
                            >
                                Supprimer
                            </button>
                        </div>
                    </article>
                `).join("")}
            </div>
        `
        : emptyMessage(
            "Aucun moteur enregistré pour cette fonction."
        );

    contentArea.innerHTML = `
        <h1>
            Moteurs
        </h1>

        <p>
            Type d'engin :
            <strong>
                ${escapeHTML(
                    technicalFunction.engine_name ||
                    "Non renseigné"
                )}
            </strong>
        </p>

        <p>
            Fonction :
            <strong>
                ${escapeHTML(
                    technicalFunction.name
                )}
            </strong>
        </p>

        <div class="admin-functions-toolbar">
            <button
                type="button"
                id="addMotorBtn"
                class="admin-button"
            >
                Ajouter un moteur
            </button>

            <a
                href="#/admin/engines/${engineId}/functions"
                class="tile"
            >
                Retour aux fonctions
            </a>
        </div>

        <p
            id="motorMessage"
            role="status"
            aria-live="polite"
        ></p>

        <div id="motorFormContainer"></div>

        ${createPanel(
            "Moteurs associés",
            motorCards
        )}
    `;

    /* =====================================================
       AJOUT D'UN MOTEUR
       ===================================================== */

    const addButton =
        document.getElementById(
            "addMotorBtn"
        );

    if (
        technicalFunction.function_type !==
        "PRIMARY"
    ) {
        addButton.disabled = true;
        addButton.title =
            "Ajout réservé aux fonctions principales.";
    } else {
        addButton.addEventListener(
            "click",
            () => {
                showMotorForm(functionId);
            }
        );
    }

    /* =====================================================
       MODIFICATION D'UN MOTEUR
       ===================================================== */

    contentArea.querySelectorAll(
        "[data-edit-motor]"
    ).forEach(button => {
        button.addEventListener(
            "click",
            () => {
                const motorId = positiveId(
                    button.dataset.editMotor
                );

                const selectedMotor =
                    motors.find(
                        item =>
                            Number(item.id) ===
                            motorId
                    );

                if (!selectedMotor) return;

                showMotorForm(
                    functionId,
                    selectedMotor
                );
            }
        );
    });

    /* =====================================================
       SUPPRESSION D'UN MOTEUR
       NOUVEAUTE V1.7.9
       ===================================================== */

    contentArea.querySelectorAll(
        "[data-delete-motor]"
    ).forEach(button => {
        button.addEventListener(
            "click",
            async () => {
                const motorId = positiveId(
                    button.dataset.deleteMotor
                );

                if (!motorId) return;

                const selectedMotor =
                    motors.find(
                        item =>
                            Number(item.id) ===
                            motorId
                    );

                if (!selectedMotor) return;

                await deleteAdminMotor(
                    functionId,
                    selectedMotor
                );
            }
        );
    });
}

/* ============================================================
   28. FORMULAIRE CREATE / UPDATE MOTEUR
   ============================================================ */

function showMotorForm(
    functionId,
    existing = null
) {
    const container =
        document.getElementById(
            "motorFormContainer"
        );

    if (!container) return;

    container.innerHTML = `
        <section class="panel">
            <h2>
                ${
                    existing
                        ? "Modifier le moteur"
                        : "Ajouter un moteur"
                }
            </h2>

            <form
                id="adminMotorForm"
                class="admin-function-form"
            >
                <label for="motorName">
                    Nom du moteur
                </label>

                <input
                    id="motorName"
                    type="text"
                    maxlength="120"
                    required
                >

                <label for="motorDescription">
                    Description technique
                </label>

                <textarea
                    id="motorDescription"
                    maxlength="5000"
                ></textarea>

                <div class="admin-functions-toolbar">
                    <button
                        type="submit"
                        class="admin-button"
                    >
                        Enregistrer
                    </button>

                    <button
                        type="button"
                        id="cancelMotorForm"
                    >
                        Annuler
                    </button>
                </div>

                <p
                    id="motorFormError"
                    class="error"
                    role="alert"
                    hidden
                ></p>
            </form>
        </section>
    `;

    const nameInput =
        document.getElementById(
            "motorName"
        );

    const descriptionInput =
        document.getElementById(
            "motorDescription"
        );

    const form =
        document.getElementById(
            "adminMotorForm"
        );

    const errorBox =
        document.getElementById(
            "motorFormError"
        );

    nameInput.value =
        existing?.name || "";

    descriptionInput.value =
        existing?.description || "";

    document.getElementById(
        "cancelMotorForm"
    ).addEventListener(
        "click",
        () => {
            container.innerHTML = "";
        }
    );

    form.addEventListener(
        "submit",
        async event => {
            event.preventDefault();

            errorBox.hidden = true;
            errorBox.textContent = "";

            const name =
                nameInput.value.trim();

            const description =
                descriptionInput.value.trim();

            if (
                !name ||
                name.length > 120
            ) {
                errorBox.textContent =
                    "Le nom du moteur est obligatoire.";

                errorBox.hidden = false;
                return;
            }

            if (description.length > 5000) {
                errorBox.textContent =
                    "La description est trop longue.";

                errorBox.hidden = false;
                return;
            }

            const body = {
                name,
                description
            };

            const isUpdate =
                Boolean(existing);

            const path = isUpdate
                ? `/admin/motors/${existing.id}`
                : `/admin/functions/${functionId}/motors`;

            const method = isUpdate
                ? "PUT"
                : "POST";

            const submitButton =
                form.querySelector(
                    'button[type="submit"]'
                );

            submitButton.disabled = true;

            try {
                const result = await adminRequest(
                    path,
                    method,
                    body
                );

                if (!result.success) {
                    throw new Error(
                        result.error ||
                        "Enregistrement du moteur impossible"
                    );
                }

                await showAdminMotors(
                    functionId
                );

                showMessage(
                    isUpdate
                        ? "Moteur modifié avec succès."
                        : "Moteur ajouté avec succès.",
                    "success",
                    "motorMessage"
                );

            } catch (error) {
                errorBox.textContent =
                    error.message;

                errorBox.hidden = false;
                submitButton.disabled = false;
            }
        }
    );

    container.scrollIntoView({
        behavior: "smooth",
        block: "nearest"
    });

    nameInput.focus();
}

/* ============================================================
   29. DELETE CONTROLE DES MOTEURS
   NOUVEAUTE V1.7.9

   DELETE /admin/motors/:id

   ============================================================ */

async function deleteAdminMotor(
    functionId,
    selectedMotor
) {
    const motorId =
        positiveId(selectedMotor.id);

    if (!motorId) return;

    /* --------------------------------------------------------
       CONFIRMATION ADMINISTRATEUR
       -------------------------------------------------------- */

    const confirmed = window.confirm(
        "SUPPRESSION D'UN MOTEUR\n\n" +
        "Nom : " +
        selectedMotor.name + "\n\n" +
        "Identifiant moteur : " +
        motorId + "\n\n" +
        "Cette opération est définitive.\n\n" +
        "La suppression sera refusée si le moteur " +
        "possède des composants techniques, " +
        "des photos ou des outillages associés.\n\n" +
        "Confirmer la suppression ?"
    );

    if (!confirmed) return;

    /* --------------------------------------------------------
       BOUTON TEMPORAIREMENT DESACTIVE
       -------------------------------------------------------- */

    const button = contentArea.querySelector(
        `[data-delete-motor="${motorId}"]`
    );

    if (button) {
        button.disabled = true;
        button.textContent = "Suppression...";
    }

    try {
        /* ----------------------------------------------------
           APPEL DU WORKER V1.7.9
           ---------------------------------------------------- */

        const result = await adminRequest(
            `/admin/motors/${motorId}`,
            "DELETE"
        );

        if (!result.success) {
            throw new Error(
                result.error ||
                "Suppression non confirmée"
            );
        }

        if (
            Number(result.deleted_id) !== motorId
        ) {
            throw new Error(
                "Identifiant de suppression incorrect."
            );
        }

        /* ----------------------------------------------------
           ACTUALISATION
           ---------------------------------------------------- */

        await showAdminMotors(functionId);

        showMessage(
            `Le moteur "${selectedMotor.name}" ` +
            `a été supprimé avec succès.` +
            (
                result.audit_logged
                    ? " Opération journalisée."
                    : " Journalisation non confirmée."
            ),
            result.audit_logged
                ? "success"
                : "error",
            "motorMessage"
        );

    } catch (error) {
        console.error(
            "MEKA MOTOR DELETE ERROR :",
            error
        );

        let message = error.message;

        /* ----------------------------------------------------
           REFUS POUR DEPENDANCES
           ---------------------------------------------------- */

        if (
            error.status === 409 &&
            error.details?.linked
        ) {
            const linked =
                error.details.linked;

            const dependencies = [
                ["Codeurs", linked.encoders_count],
                ["Compartiments", linked.compartments_count],
                ["Limit switch", linked.limit_switches_count],
                ["Capteurs", linked.sensors_count],
                ["Photos", linked.photos_count],
                ["Outillages", linked.tools_count]
            ];

            const existingDependencies =
                dependencies.filter(
                    ([, count]) =>
                        Number(count || 0) > 0
                );

            if (existingDependencies.length) {
                message += "\nDépendances détectées :\n";

                message += existingDependencies
                    .map(
                        ([name, count]) =>
                            `${name} : ${count}`
                    )
                    .join("\n");
            }
        }

        showMessage(
            message,
            "error",
            "motorMessage"
        );

    } finally {
        const currentButton =
            contentArea.querySelector(
                `[data-delete-motor="${motorId}"]`
            );

        if (currentButton) {
            currentButton.disabled = false;
            currentButton.textContent = "Supprimer";
        }
    }
}

/* ============================================================
   30. JOURNAL D'ACTIVITE
   ============================================================ */

async function showAdminActivity() {
    if (!await verifyAdminSession()) {
        location.hash = "#/";
        openAdminLogin();
        return;
    }

    updateBreadcrumb([
        ["Accueil", "#/"],
        ["Administration", "#/admin"],
        ["Journal d'activité"]
    ]);

    contentArea.innerHTML = `
        <h1>Journal d'activité</h1>

        <p>
            Historique des opérations administrateur.
        </p>

        <section class="panel">
            <div class="activity-controls">
                <label for="activityScope">
                    Périmètre
                </label>

                <select id="activityScope">
                    <option value="all">
                        Toutes les sessions
                    </option>

                    <option value="current">
                        Session actuelle
                    </option>
                </select>

                <label for="activityAction">
                    Action
                </label>

                <select id="activityAction">
                    <option value="">
                        Toutes
                    </option>

                    <option value="CREATE">
                        CREATE
                    </option>

                    <option value="UPDATE">
                        UPDATE
                    </option>

                    <option value="DELETE">
                        DELETE
                    </option>
                </select>

                <button
                    type="button"
                    id="activityRefresh"
                    class="admin-button"
                >
                    Actualiser
                </button>
            </div>

            <p
                id="activityCount"
                aria-live="polite"
            ></p>

            <div id="activityResults"></div>

            <section
                id="activityDetails"
                class="activity-details"
                hidden
            ></section>
        </section>

        <a
            href="#/admin"
            class="tile"
        >
            Retour à l'administration
        </a>
    `;

    document.getElementById(
        "activityScope"
    ).addEventListener(
        "change",
        loadActivityRecords
    );

    document.getElementById(
        "activityAction"
    ).addEventListener(
        "change",
        renderActivityRows
    );

    document.getElementById(
        "activityRefresh"
    ).addEventListener(
        "click",
        loadActivityRecords
    );

    await loadActivityRecords();
}

async function loadActivityRecords() {
    const container =
        document.getElementById(
            "activityResults"
        );

    if (!container) return;

    container.textContent =
        "Chargement du journal...";

    const scope =
        document.getElementById(
            "activityScope"
        ).value;

    const path = scope === "current"
        ? "/admin/audit-logs?session=current&limit=50"
        : "/admin/audit-logs?limit=50";

    try {
        const result = await adminRequest(path);

        if (!Array.isArray(result)) {
            throw new Error(
                "Format du journal inattendu"
            );
        }

        activityRecords = result;

        const details =
            document.getElementById(
                "activityDetails"
            );

        details.hidden = true;
        details.innerHTML = "";

        renderActivityRows();

    } catch (error) {
        activityRecords = [];

        container.innerHTML = `
            <p class="error">
                ${escapeHTML(error.message)}
            </p>
        `;

        document.getElementById(
            "activityCount"
        ).textContent =
            "Journal indisponible";
    }
}

function renderActivityRows() {
    const container =
        document.getElementById(
            "activityResults"
        );

    if (!container) return;

    const action =
        document.getElementById(
            "activityAction"
        ).value;

    const records = activityRecords.filter(
        item =>
            !action ||
            item.action === action
    );

    document.getElementById(
        "activityCount"
    ).textContent =
        `${records.length} opération(s) affichée(s)`;

    if (!records.length) {
        container.innerHTML = emptyMessage(
            "Aucune opération pour ce filtre."
        );
        return;
    }

    container.innerHTML = `
        <div class="activity-table-wrap">
            <table class="activity-table">
                <thead>
                    <tr>
                        <th>Date</th>
                        <th>Action</th>
                        <th>Élément</th>
                        <th>Type</th>
                        <th>Session</th>
                        <th>Détails</th>
                    </tr>
                </thead>

                <tbody>
                    ${records.map(
                        (item, index) => `
                            <tr>
                                <td>
                                    ${escapeHTML(
                                        formatDate(
                                            item.created_at
                                        )
                                    )}
                                </td>

                                <td>
                                    ${escapeHTML(
                                        item.action
                                    )}
                                </td>

                                <td>
                                    ${escapeHTML(
                                        item.entity_name || ""
                                    )}
                                </td>

                                <td>
                                    ${escapeHTML(
                                        item.entity_type || ""
                                    )}
                                </td>

                                <td>
                                    ${escapeHTML(
                                        item.session_id
                                    )}
                                </td>

                                <td>
                                    <button
                                        type="button"
                                        data-activity-detail="${index}"
                                    >
                                        Voir
                                    </button>
                                </td>
                            </tr>
                        `
                    ).join("")}
                </tbody>
            </table>
        </div>
    `;

    container.querySelectorAll(
        "[data-activity-detail]"
    ).forEach(button => {
        button.addEventListener(
            "click",
            () => {
                const index = Number(
                    button.dataset.activityDetail
                );

                showActivityDetails(
                    records[index]
                );
            }
        );
    });
}

function formatSnapshot(value) {
    if (
        value === null ||
        value === undefined
    ) {
        return "Non renseigné";
    }

    try {
        const parsed =
            typeof value === "string"
                ? JSON.parse(value)
                : value;

        return JSON.stringify(
            parsed,
            null,
            2
        );

    } catch {
        return String(value);
    }
}

function showActivityDetails(item) {
    if (!item) return;

    const container =
        document.getElementById(
            "activityDetails"
        );

    if (!container) return;

    container.hidden = false;

    container.innerHTML = `
        <h3>
            Détails de l'opération
            ${escapeHTML(item.action)}
        </h3>

        <p>
            <strong>Élément :</strong>
            ${escapeHTML(
                item.entity_name || ""
            )}
        </p>

        <p>
            <strong>Identifiant :</strong>
            ${escapeHTML(item.entity_id)}
        </p>

        <p>
            <strong>Session :</strong>
            ${escapeHTML(item.session_id)}
        </p>

        <h4>Anciennes valeurs</h4>

        <pre>${escapeHTML(
            formatSnapshot(
                item.old_data
            )
        )}</pre>

        <h4>Nouvelles valeurs</h4>

        <pre>${escapeHTML(
            formatSnapshot(
                item.new_data
            )
        )}</pre>
    `;

    container.scrollIntoView({
        behavior: "smooth",
        block: "nearest"
    });
}

/* ============================================================
   31. RECHERCHE
   ============================================================ */

async function showSearch(query) {
    const text = query.toLowerCase();

    const [engines, functions] =
        await Promise.all([
            apiGet("/engines", true),
            apiGet("/functions", true)
        ]);

    const engineResults = engines.filter(
        item =>
            String(item.name || "")
                .toLowerCase()
                .includes(text)
    );

    const functionResults = functions.filter(
        item =>
            String(item.name || "")
                .toLowerCase()
                .includes(text)
    );

    updateBreadcrumb([
        ["Accueil", "#/"],
        ["Recherche"]
    ]);

    contentArea.innerHTML = `
        <h1>Résultats de recherche</h1>

        <p>
            Recherche :
            ${escapeHTML(query)}
        </p>

        ${createPanel(
            "Types d'engins",
            engineResults.length
                ? `
                    <div class="grid">
                        ${engineResults.map(
                            item => createLink(
                                `#/engine/${item.id}`,
                                item.name
                            )
                        ).join("")}
                    </div>
                `
                : emptyMessage()
        )}

        ${createPanel(
            "Fonctions",
            functionResults.length
                ? `
                    <div class="grid">
                        ${functionResults.map(
                            item => createLink(
                                `#/function/${item.id}`,
                                item.name
                            )
                        ).join("")}
                    </div>
                `
                : emptyMessage()
        )}
    `;
}

/* ============================================================
   32. DOCUMENTS
   ============================================================ */

function showDocuments() {
    updateBreadcrumb([
        ["Accueil", "#/"],
        ["Documents"]
    ]);

    contentArea.innerHTML = `
        <h1>Documents techniques</h1>

        <p>
            Les documents sont accessibles depuis
            les fonctions et les équipements concernés.
        </p>

        <div class="grid">
            ${createLink(
                "#/category/RTG",
                "Documents RTG"
            )}

            ${createLink(
                "#/category/STS",
                "Documents STS"
            )}
        </div>
    `;
}

/* ============================================================
   33. FORMATIONS
   ============================================================ */

function showTrainings() {
    updateBreadcrumb([
        ["Accueil", "#/"],
        ["Formations"]
    ]);

    contentArea.innerHTML = `
        <h1>Formations techniques</h1>

        <p>
            Espace consacré aux formations
            RTG et STS.
        </p>

        <div class="grid">
            ${createLink(
                "#/category/RTG",
                "Formations RTG"
            )}

            ${createLink(
                "#/category/STS",
                "Formations STS"
            )}
        </div>
    `;
}

/* ============================================================
   34. A PROPOS
   ============================================================ */

function showAbout() {
    updateBreadcrumb([
        ["Accueil", "#/"],
        ["À propos"]
    ]);

    contentArea.innerHTML = `
        <section class="panel">
            <h1>À propos de MEKA</h1>

            <p>
                MEKA RTG & STS est une plateforme
                de connaissances techniques destinée
                aux techniciens intervenant sur
                les engins portuaires RTG et STS.
            </p>
        </section>
    `;
}

/* ============================================================
   35. ROUTEUR PRINCIPAL
   ============================================================ */

/* Administration des codeurs V1.8.1 : GET, CREATE, UPDATE, DELETE. */
async function showAdminEncoders(motorId) {
    if (!motorId || !adminSessionToken) throw new Error("Session administrateur requise");
    const response = await adminRequest(`/admin/motors/${motorId}/encoders`);
    const encoders = response.encoders || [];
    contentArea.innerHTML = `<h1>Gérer les codeurs du moteur #${motorId}</h1>
      <a href="#/admin/functions/${response.motor.function_id}/motors" class="admin-button">Retour aux moteurs</a>
      <button type="button" id="addEncoderBtn" class="admin-button">Ajouter un codeur</button>
      <div id="encoderFormContainer"></div>
      ${encoders.length ? encoders.map(e => `<article class="component">
        <h3>${escapeHTML(e.name)} (ID ${escapeHTML(e.id)})</h3>
        <p>${escapeHTML(e.description || "")}</p>
        <a class="admin-button" href="#/admin/encoders/${e.id}/documents">Documents</a>
          <button type="button" class="admin-button" data-edit-encoder="${e.id}">Modifier</button>
        <button type="button" class="delete-engine-button" data-delete-encoder="${e.id}">Supprimer</button>
      </article>`).join("") : `<p>Aucun codeur enregistré.</p>`}`;
    document.getElementById("addEncoderBtn").addEventListener("click", () => showEncoderForm(motorId));
    contentArea.querySelectorAll("[data-edit-encoder]").forEach(button => button.addEventListener("click", () => {
        const encoder = encoders.find(e => Number(e.id) === Number(button.dataset.editEncoder));
        if (encoder) showEncoderForm(motorId, encoder);
    }));
    contentArea.querySelectorAll("[data-delete-encoder]").forEach(button => button.addEventListener("click", async () => {
        const encoder = encoders.find(e => Number(e.id) === Number(button.dataset.deleteEncoder));
        if (!encoder) return;
        if (!confirm(`Supprimer définitivement le codeur ${encoder.name} (ID ${encoder.id}) ?`)) return;
        try {
            await adminRequest(`/admin/encoders/${encoder.id}`, "DELETE");
            await showAdminEncoders(motorId);
        } catch (error) { alert(error.message || "Suppression impossible"); }
    }));
}
function showEncoderForm(motorId, existing = null) {
    const container = document.getElementById("encoderFormContainer");
    if (!container) return;
    container.innerHTML = `<form id="encoderForm"><h3>${existing ? "Modifier le codeur" : "Nouveau codeur"}</h3>
      <label>Nom du codeur <input name="name" required maxlength="120" value="${escapeHTML(existing?.name || "")}"></label>
      <label>Description <textarea name="description" maxlength="5000">${escapeHTML(existing?.description || "")}</textarea></label>
      <button type="submit" class="admin-button">Enregistrer</button>
      <button type="button" id="cancelEncoderBtn">Annuler</button>
      <p id="encoderFormStatus" role="status"></p></form>`;
    document.getElementById("cancelEncoderBtn").addEventListener("click", () => { container.innerHTML = ""; });
    document.getElementById("encoderForm").addEventListener("submit", async event => {
        event.preventDefault();
        const form = event.currentTarget;
        const name = form.elements.name.value.trim();
        const description = form.elements.description.value.trim();
        if (!name) return;
        const status = document.getElementById("encoderFormStatus");
        try {
            const path = existing ? `/admin/encoders/${existing.id}` : `/admin/motors/${motorId}/encoders`;
            await adminRequest(path, existing ? "PUT" : "POST", {name, description});
            await showAdminEncoders(motorId);
        } catch (error) { status.textContent = error.message || "Enregistrement impossible"; }
    });
}

/* Administration des capteurs moteurs V1.8.1 : GET, CREATE, UPDATE, DELETE. */
async function showAdminMotorSensors(motorId) {
    if (!motorId || !adminSessionToken) throw new Error("Session administrateur requise");
    const response = await adminRequest(`/admin/motors/${motorId}/motor-sensors`);
    const sensors = response.sensors || [];
    contentArea.innerHTML = `<h1>Gérer les capteurs moteurs du moteur #${motorId}</h1>
      <a href="#/admin/functions/${response.motor.function_id}/motors" class="admin-button">Retour aux moteurs</a>
      <button type="button" id="addSensorBtn" class="admin-button">Ajouter un capteur</button>
      <div id="sensorFormContainer"></div>
      ${sensors.length ? sensors.map(e => `<article class="component">
        <h3>${escapeHTML(e.name)} (ID ${escapeHTML(e.id)})</h3>
        <p>${escapeHTML(e.description || "")}</p>
        <a class="admin-button" href="#/admin/motor-sensors/${e.id}/documents">Documents</a>
          <button type="button" class="admin-button" data-edit-sensor="${e.id}">Modifier</button>
        <button type="button" class="delete-engine-button" data-delete-sensor="${e.id}">Supprimer</button>
      </article>`).join("") : `<p>Aucun capteur enregistré.</p>`}`;
    document.getElementById("addSensorBtn").addEventListener("click", () => showMotorSensorForm(motorId));
    contentArea.querySelectorAll("[data-edit-sensor]").forEach(button => button.addEventListener("click", () => {
        const sensor = sensors.find(e => Number(e.id) === Number(button.dataset.editSensor));
        if (sensor) showMotorSensorForm(motorId, sensor);
    }));
    contentArea.querySelectorAll("[data-delete-sensor]").forEach(button => button.addEventListener("click", async () => {
        const sensor = sensors.find(e => Number(e.id) === Number(button.dataset.deleteSensor));
        if (!sensor) return;
        if (!confirm(`Supprimer définitivement le capteur ${sensor.name} (ID ${sensor.id}) ?`)) return;
        try {
            await adminRequest(`/admin/motor-sensors/${sensor.id}`, "DELETE");
            await showAdminMotorSensors(motorId);
        } catch (error) { alert(error.message || "Suppression impossible"); }
    }));
}
function showMotorSensorForm(motorId, existing = null) {
    const container = document.getElementById("sensorFormContainer");
    if (!container) return;
    container.innerHTML = `<form id="sensorForm"><h3>${existing ? "Modifier le capteur" : "Nouveau capteur"}</h3>
      <label>Nom du capteur <input name="name" required maxlength="120" value="${escapeHTML(existing?.name || "")}"></label>
      <label>Description <textarea name="description" maxlength="5000">${escapeHTML(existing?.description || "")}</textarea></label>
      <button type="submit" class="admin-button">Enregistrer</button>
      <button type="button" id="cancelSensorBtn">Annuler</button>
      <p id="sensorFormStatus" role="status"></p></form>`;
    document.getElementById("cancelSensorBtn").addEventListener("click", () => { container.innerHTML = ""; });
    document.getElementById("sensorForm").addEventListener("submit", async event => {
        event.preventDefault();
        const form = event.currentTarget;
        const name = form.elements.name.value.trim();
        const description = form.elements.description.value.trim();
        if (!name) return;
        const status = document.getElementById("sensorFormStatus");
        try {
            const path = existing ? `/admin/motor-sensors/${existing.id}` : `/admin/motors/${motorId}/motor-sensors`;
            await adminRequest(path, existing ? "PUT" : "POST", {name, description});
            await showAdminMotorSensors(motorId);
        } catch (error) { status.textContent = error.message || "Enregistrement impossible"; }
    });
}

async function showAdminMotorLimitSwitches(motorId) {
    if (!motorId || !adminSessionToken) throw new Error("Session administrateur requise");
    const response = await adminRequest(`/admin/motors/${motorId}/motor-limit-switches`);
    const limitSwitches = response.limit_switches || [];
    contentArea.innerHTML = `<h1>Gérer les fins de course moteurs du moteur #${motorId}</h1>
      <a href="#/admin/functions/${response.motor.function_id}/motors" class="admin-button">Retour aux moteurs</a>
      <button type="button" id="addLimitSwitchBtn" class="admin-button">Ajouter un fin de course</button>
      <div id="limitSwitchFormContainer"></div>
      ${limitSwitches.length ? limitSwitches.map(e => `<article class="component">
        <h3>${escapeHTML(e.name)} (ID ${escapeHTML(e.id)})</h3>
        <p>${escapeHTML(e.description || "")}</p>
        <a class="admin-button" href="#/admin/motor-limit-switches/${e.id}/documents">Documents</a>
          <button type="button" class="admin-button" data-edit-limit-switch="${e.id}">Modifier</button>
        <button type="button" class="delete-engine-button" data-delete-limit-switch="${e.id}">Supprimer</button>
      </article>`).join("") : `<p>Aucun fin de course enregistré.</p>`}`;
    document.getElementById("addLimitSwitchBtn").addEventListener("click", () => showMotorLimitSwitchForm(motorId));
    contentArea.querySelectorAll("[data-edit-limit-switch]").forEach(button => button.addEventListener("click", () => {
        const limitSwitch = limitSwitches.find(e => Number(e.id) === Number(button.dataset.editLimitSwitch));
        if (limitSwitch) showMotorLimitSwitchForm(motorId, limitSwitch);
    }));
    contentArea.querySelectorAll("[data-delete-limit-switch]").forEach(button => button.addEventListener("click", async () => {
        const limitSwitch = limitSwitches.find(e => Number(e.id) === Number(button.dataset.deleteLimitSwitch));
        if (!limitSwitch) return;
        if (!confirm(`Supprimer définitivement le fin de course ${limitSwitch.name} (ID ${limitSwitch.id}) ?`)) return;
        try {
            await adminRequest(`/admin/motor-limit-switches/${limitSwitch.id}`, "DELETE");
            await showAdminMotorLimitSwitches(motorId);
        } catch (error) { alert(error.message || "Suppression impossible"); }
    }));
}
function showMotorLimitSwitchForm(motorId, existing = null) {
    const container = document.getElementById("limitSwitchFormContainer");
    if (!container) return;
    container.innerHTML = `<form id="limitSwitchForm"><h3>${existing ? "Modifier le fin de course" : "Nouveau fin de course"}</h3>
      <label>Nom du fin de course <input name="name" required maxlength="120" value="${escapeHTML(existing?.name || "")}"></label>
      <label>Description <textarea name="description" maxlength="5000">${escapeHTML(existing?.description || "")}</textarea></label>
      <button type="submit" class="admin-button">Enregistrer</button>
      <button type="button" id="cancelLimitSwitchBtn">Annuler</button>
      <p id="limitSwitchFormStatus" role="status"></p></form>`;
    document.getElementById("cancelLimitSwitchBtn").addEventListener("click", () => { container.innerHTML = ""; });
    document.getElementById("limitSwitchForm").addEventListener("submit", async event => {
        event.preventDefault();
        const form = event.currentTarget;
        const name = form.elements.name.value.trim();
        const description = form.elements.description.value.trim();
        if (!name) return;
        const status = document.getElementById("limitSwitchFormStatus");
        try {
            const path = existing ? `/admin/motor-limit-switches/${existing.id}` : `/admin/motors/${motorId}/motor-limit-switches`;
            await adminRequest(path, existing ? "PUT" : "POST", {name, description});
            await showAdminMotorLimitSwitches(motorId);
        } catch (error) { status.textContent = error.message || "Enregistrement impossible"; }
    });
}

/* V1.13.0 - Administration des compartiments moteurs. */
async function showAdminMotorCompartments(motorId) {
    if (!motorId || !adminSessionToken) throw new Error("Session administrateur requise");
    const response = await adminRequest(`/admin/motors/${motorId}/compartments`);
    const compartments = response.compartments || [];
    contentArea.innerHTML = `<h1>Gérer les compartiments moteurs du moteur #${motorId}</h1>
      <a href="#/admin/functions/${response.motor.function_id}/motors" class="admin-button">Retour aux moteurs</a>
      <button type="button" id="addCompartmentBtn" class="admin-button">Ajouter un compartiment</button>
      <div id="compartmentFormContainer"></div>
      ${compartments.length ? compartments.map(e => `<article class="component">
        <h3>${escapeHTML(e.name)} (ID ${escapeHTML(e.id)})</h3>
        <p>${escapeHTML(e.description || "")}</p>
        <a class="admin-button" href="#/admin/motor-compartments/${e.id}/photos">Photos</a>
          <a class="admin-button" href="#/admin/motor-compartments/${e.id}/tools">Outillages</a>
          <button type="button" class="admin-button" data-edit-compartment="${e.id}">Modifier</button>
        <button type="button" class="delete-engine-button" data-delete-compartment="${e.id}">Supprimer</button>
      </article>`).join("") : `<p>Aucun compartiment enregistré.</p>`}`;
    document.getElementById("addCompartmentBtn").addEventListener("click", () => showMotorCompartmentForm(motorId));
    contentArea.querySelectorAll("[data-edit-compartment]").forEach(button => button.addEventListener("click", () => {
        const compartment = compartments.find(e => Number(e.id) === Number(button.dataset.editCompartment));
        if (compartment) showMotorCompartmentForm(motorId, compartment);
    }));
    contentArea.querySelectorAll("[data-delete-compartment]").forEach(button => button.addEventListener("click", async () => {
        const compartment = compartments.find(e => Number(e.id) === Number(button.dataset.deleteCompartment));
        if (!compartment) return;
        if (!confirm(`Supprimer définitivement le compartiment ${compartment.name} (ID ${compartment.id}) ?`)) return;
        try {
            await adminRequest(`/admin/motor-compartments/${compartment.id}`, "DELETE");
            await showAdminMotorCompartments(motorId);
        } catch (error) { alert(error.message || "Suppression impossible"); }
    }));
}
function showMotorCompartmentForm(motorId, existing = null) {
    const container = document.getElementById("compartmentFormContainer");
    if (!container) return;
    container.innerHTML = `<form id="compartmentForm"><h3>${existing ? "Modifier le compartiment" : "Nouveau compartiment"}</h3>
      <label>Nom du compartiment <input name="name" required maxlength="120" value="${escapeHTML(existing?.name || "")}"></label>
      <label>Description <textarea name="description" maxlength="5000">${escapeHTML(existing?.description || "")}</textarea></label>
      <button type="submit" class="admin-button">Enregistrer</button>
      <button type="button" id="cancelCompartmentBtn">Annuler</button>
      <p id="compartmentFormStatus" role="status"></p></form>`;
    document.getElementById("cancelCompartmentBtn").addEventListener("click", () => { container.innerHTML = ""; });
    document.getElementById("compartmentForm").addEventListener("submit", async event => {
        event.preventDefault();
        const form = event.currentTarget;
        const name = form.elements.name.value.trim();
        const description = form.elements.description.value.trim();
        if (!name) return;
        const status = document.getElementById("compartmentFormStatus");
        try {
            const path = existing ? `/admin/motor-compartments/${existing.id}` : `/admin/motors/${motorId}/compartments`;
            await adminRequest(path, existing ? "PUT" : "POST", {name, description});
            await showAdminMotorCompartments(motorId);
        } catch (error) { status.textContent = error.message || "Enregistrement impossible"; }
    });
}

/* V1.11.0 - Administration des capteurs de fonction. */
async function showAdminFunctionSensors(functionId) {
    if (!await verifyAdminSession()) { location.hash="#/"; openAdminLogin(); return; }
    const response = await adminRequest(`/admin/functions/${functionId}/sensors`);
    const sensors = response.sensors || [];
    const fn = response.function;
    updateBreadcrumb([["Accueil","#/"],["Administration","#/admin"],["Fonctions",`#/admin/engines/${fn.engine_type_id}/functions`],[`Capteurs de ${fn.name}`]]);
    contentArea.innerHTML = `<h1>Capteurs de fonction : ${escapeHTML(fn.name)}</h1>
      <a class="admin-button" href="#/admin/engines/${fn.engine_type_id}/functions">Retour aux fonctions</a>
      <button type="button" class="admin-button" id="addFunctionSensor">Ajouter un capteur</button>
      <div id="functionSensorFormContainer"></div>
      ${sensors.length ? sensors.map(item=>`<article class="component">
        <h3>${escapeHTML(item.name)} (ID ${escapeHTML(item.id)})</h3>
        <p>${escapeHTML(item.description || "")}</p>
        <button type="button" class="admin-button" data-edit-function-sensor="${item.id}">Modifier</button>
        <button type="button" class="delete-engine-button" data-delete-function-sensor="${item.id}">Supprimer</button>
      </article>`).join("") : emptyMessage("Aucun capteur de fonction enregistré.")}`;
    document.getElementById("addFunctionSensor").addEventListener("click",()=>showFunctionSensorForm(functionId));
    contentArea.querySelectorAll("[data-edit-function-sensor]").forEach(button=>button.addEventListener("click",()=>{
        const item=sensors.find(x=>Number(x.id)===Number(button.dataset.editFunctionSensor));
        if(item) showFunctionSensorForm(functionId,item);
    }));
    contentArea.querySelectorAll("[data-delete-function-sensor]").forEach(button=>button.addEventListener("click",async()=>{
        const item=sensors.find(x=>Number(x.id)===Number(button.dataset.deleteFunctionSensor));
        if(!item || !confirm(`Supprimer le capteur ${item.name} (ID ${item.id}) ?`)) return;
        button.disabled=true;
        try { await adminRequest(`/admin/function-sensors/${item.id}`,"DELETE"); await showAdminFunctionSensors(functionId); }
        catch(error) { alert(error.message || "Suppression impossible"); button.disabled=false; }
    }));
}
function showFunctionSensorForm(functionId,existing=null) {
    const container=document.getElementById("functionSensorFormContainer");
    if(!container) return;
    container.innerHTML=`<form id="functionSensorForm" class="admin-function-form">
      <h3>${existing ? "Modifier le capteur" : "Ajouter un capteur"}</h3>
      <label>Nom <input name="name" maxlength="120" required value="${escapeHTML(existing?.name || "")}"></label>
      <label>Description <textarea name="description" maxlength="5000">${escapeHTML(existing?.description || "")}</textarea></label>
      <button type="submit" class="admin-button">Enregistrer</button>
      <button type="button" id="cancelFunctionSensor">Annuler</button>
      <p id="functionSensorStatus" role="status"></p></form>`;
    document.getElementById("cancelFunctionSensor").addEventListener("click",()=>container.innerHTML="");
    document.getElementById("functionSensorForm").addEventListener("submit",async event=>{
        event.preventDefault();
        const form=event.currentTarget;
        const name=form.elements.name.value.trim();
        const description=form.elements.description.value.trim();
        if(!name) return;
        const button=form.querySelector('[type="submit"]');button.disabled=true;
        try {
            await adminRequest(existing ? `/admin/function-sensors/${existing.id}` : `/admin/functions/${functionId}/sensors`,existing ? "PUT" : "POST",{name,description});
            await showAdminFunctionSensors(functionId);
        } catch(error) { document.getElementById("functionSensorStatus").textContent=error.message || "Enregistrement impossible";button.disabled=false; }
    });
}

/* V1.14.0 - Administration des équipements support. */
/* V1.11.0 - Administration des équipements de fonction. */
async function showAdminSupportEquipments(functionId) {
    if (!await verifyAdminSession()) { location.hash="#/"; openAdminLogin(); return; }
    const response = await adminRequest(`/admin/functions/${functionId}/support-equipments`);
    const equipments = response.equipments || [];
    const fn = response.function;
    updateBreadcrumb([["Accueil","#/"],["Administration","#/admin"],["Fonctions",`#/admin/engines/${fn.engine_type_id}/functions`],[`Équipements de ${fn.name}`]]);
    contentArea.innerHTML = `<h1>Équipements de fonction : ${escapeHTML(fn.name)}</h1>
      <a class="admin-button" href="#/admin/engines/${fn.engine_type_id}/functions">Retour aux fonctions</a>
      <button type="button" class="admin-button" id="addSupportEquipment">Ajouter un équipement</button>
      <div id="supportEquipmentFormContainer"></div>
      ${equipments.length ? equipments.map(item=>`<article class="component">
        <h3>${escapeHTML(item.name)} (ID ${escapeHTML(item.id)})</h3>
        <p>${escapeHTML(item.description || "")}</p>
        <a class="admin-button" href="#/admin/support-equipments/${item.id}/documents">Documents</a>
        <button type="button" class="admin-button" data-edit-support-equipment="${item.id}">Modifier</button>
        <button type="button" class="delete-engine-button" data-delete-support-equipment="${item.id}">Supprimer</button>
      </article>`).join("") : emptyMessage("Aucun équipement de fonction enregistré.")}`;
    document.getElementById("addSupportEquipment").addEventListener("click",()=>showSupportEquipmentForm(functionId));
    contentArea.querySelectorAll("[data-edit-support-equipment]").forEach(button=>button.addEventListener("click",()=>{
        const item=equipments.find(x=>Number(x.id)===Number(button.dataset.editSupportEquipment));
        if(item) showSupportEquipmentForm(functionId,item);
    }));
    contentArea.querySelectorAll("[data-delete-support-equipment]").forEach(button=>button.addEventListener("click",async()=>{
        const item=equipments.find(x=>Number(x.id)===Number(button.dataset.deleteSupportEquipment));
        if(!item || !confirm(`Supprimer le équipement ${item.name} (ID ${item.id}) ?`)) return;
        button.disabled=true;
        try { await adminRequest(`/admin/support-equipments/${item.id}`,"DELETE"); await showAdminSupportEquipments(functionId); }
        catch(error) { alert(error.message || "Suppression impossible"); button.disabled=false; }
    }));
}
function showSupportEquipmentForm(functionId,existing=null) {
    const container=document.getElementById("supportEquipmentFormContainer");
    if(!container) return;
    container.innerHTML=`<form id="supportEquipmentForm" class="admin-function-form">
      <h3>${existing ? "Modifier le équipement" : "Ajouter un équipement"}</h3>
      <label>Nom <input name="name" maxlength="120" required value="${escapeHTML(existing?.name || "")}"></label>
      <label>Description <textarea name="description" maxlength="5000">${escapeHTML(existing?.description || "")}</textarea></label>
      <button type="submit" class="admin-button">Enregistrer</button>
      <button type="button" id="cancelSupportEquipment">Annuler</button>
      <p id="supportEquipmentStatus" role="status"></p></form>`;
    document.getElementById("cancelSupportEquipment").addEventListener("click",()=>container.innerHTML="");
    document.getElementById("supportEquipmentForm").addEventListener("submit",async event=>{
        event.preventDefault();
        const form=event.currentTarget;
        const name=form.elements.name.value.trim();
        const description=form.elements.description.value.trim();
        if(!name) return;
        const button=form.querySelector('[type="submit"]');button.disabled=true;
        try {
            await adminRequest(existing ? `/admin/support-equipments/${existing.id}` : `/admin/functions/${functionId}/support-equipments`,existing ? "PUT" : "POST",{name,description});
            await showAdminSupportEquipments(functionId);
        } catch(error) { document.getElementById("supportEquipmentStatus").textContent=error.message || "Enregistrement impossible";button.disabled=false; }
    });
}

/* V1.11.0 - Administration des fins de course de fonction. */
async function showAdminFunctionLimitSwitches(functionId) {
    if (!await verifyAdminSession()) { location.hash="#/"; openAdminLogin(); return; }
    const response = await adminRequest(`/admin/functions/${functionId}/limit-switches`);
    const limit_switches = response.limit_switches || [];
    const fn = response.function;
    updateBreadcrumb([["Accueil","#/"],["Administration","#/admin"],["Fonctions",`#/admin/engines/${fn.engine_type_id}/functions`],[`Fin de courses de ${fn.name}`]]);
    contentArea.innerHTML = `<h1>Fin de courses de fonction : ${escapeHTML(fn.name)}</h1>
      <a class="admin-button" href="#/admin/engines/${fn.engine_type_id}/functions">Retour aux fonctions</a>
      <button type="button" class="admin-button" id="addFunctionLimitSwitch">Ajouter un fin de course</button>
      <div id="functionLimitSwitchFormContainer"></div>
      ${limit_switches.length ? limit_switches.map(item=>`<article class="component">
        <h3>${escapeHTML(item.name)} (ID ${escapeHTML(item.id)})</h3>
        <p>${escapeHTML(item.description || "")}</p>
        <button type="button" class="admin-button" data-edit-function-limit-switch="${item.id}">Modifier</button>
        <button type="button" class="delete-engine-button" data-delete-function-limit-switch="${item.id}">Supprimer</button>
      </article>`).join("") : emptyMessage("Aucun fin de course de fonction enregistré.")}`;
    document.getElementById("addFunctionLimitSwitch").addEventListener("click",()=>showFunctionLimitSwitchForm(functionId));
    contentArea.querySelectorAll("[data-edit-function-limit-switch]").forEach(button=>button.addEventListener("click",()=>{
        const item=limit_switches.find(x=>Number(x.id)===Number(button.dataset.editFunctionLimitSwitch));
        if(item) showFunctionLimitSwitchForm(functionId,item);
    }));
    contentArea.querySelectorAll("[data-delete-function-limit-switch]").forEach(button=>button.addEventListener("click",async()=>{
        const item=limit_switches.find(x=>Number(x.id)===Number(button.dataset.deleteFunctionLimitSwitch));
        if(!item || !confirm(`Supprimer le fin de course ${item.name} (ID ${item.id}) ?`)) return;
        button.disabled=true;
        try { await adminRequest(`/admin/function-limit-switches/${item.id}`,"DELETE"); await showAdminFunctionLimitSwitches(functionId); }
        catch(error) { alert(error.message || "Suppression impossible"); button.disabled=false; }
    }));
}
function showFunctionLimitSwitchForm(functionId,existing=null) {
    const container=document.getElementById("functionLimitSwitchFormContainer");
    if(!container) return;
    container.innerHTML=`<form id="functionLimitSwitchForm" class="admin-function-form">
      <h3>${existing ? "Modifier le fin de course" : "Ajouter un fin de course"}</h3>
      <label>Nom <input name="name" maxlength="120" required value="${escapeHTML(existing?.name || "")}"></label>
      <label>Description <textarea name="description" maxlength="5000">${escapeHTML(existing?.description || "")}</textarea></label>
      <button type="submit" class="admin-button">Enregistrer</button>
      <button type="button" id="cancelFunctionLimitSwitch">Annuler</button>
      <p id="functionLimitSwitchStatus" role="status"></p></form>`;
    document.getElementById("cancelFunctionLimitSwitch").addEventListener("click",()=>container.innerHTML="");
    document.getElementById("functionLimitSwitchForm").addEventListener("submit",async event=>{
        event.preventDefault();
        const form=event.currentTarget;
        const name=form.elements.name.value.trim();
        const description=form.elements.description.value.trim();
        if(!name) return;
        const button=form.querySelector('[type="submit"]');button.disabled=true;
        try {
            await adminRequest(existing ? `/admin/function-limit-switches/${existing.id}` : `/admin/functions/${functionId}/limit-switches`,existing ? "PUT" : "POST",{name,description});
            await showAdminFunctionLimitSwitches(functionId);
        } catch(error) { document.getElementById("functionLimitSwitchStatus").textContent=error.message || "Enregistrement impossible";button.disabled=false; }
    });
}


/* V1.15.0 - References documentaires des equipements support. */
const MEKA_DOCUMENT_TYPES = ['MANUAL','ELECTRICAL_DIAGRAM','MECHANICAL_DRAWING','HYDRAULIC_DIAGRAM','MAINTENANCE_PROCEDURE','SPARE_PARTS_CATALOG','TECHNICAL_NOTE','OTHER'];
const MEKA_DOCUMENT_LABELS = ['Manuel','Schéma électrique','Plan mécanique','Schéma hydraulique','Procédure de maintenance','Catalogue de pièces','Note technique','Autre'];
let mekaDocumentContext = null;
function mekaDocumentOptions(selected='') {
    return MEKA_DOCUMENT_TYPES.map((type,i)=>`<option value="${type}" ${selected===type?'selected':''}>${MEKA_DOCUMENT_LABELS[i]}</option>`).join('');
}
function mekaDocumentFileURL(path) {
    if(typeof path!=='string' || !/^\/(?!\/)[^\\]*$/.test(path) || path.includes('..')) return '';
    return new URL(path,'https://meka-frontend.pages.dev').href;
}
async function showAdminEquipmentDocuments(equipmentId) {
    if(!await verifyAdminSession()){location.hash='#/';openAdminLogin();return;}
    const response=await adminRequest(`/admin/support-equipments/${equipmentId}/documents`);
    const docs=response.documents||[];
    mekaDocumentContext={equipmentId};
    updateBreadcrumb([['Accueil','#/'],['Administration','#/admin'],['Documents']]);
    contentArea.innerHTML=`<h1>Documents de l'équipement (ID ${equipmentId})</h1>
      <button class="admin-button" type="button" id="mekaDocumentBack">Retour aux équipements</button>
      <button class="admin-button" type="button" id="mekaDocumentAdd">Ajouter un document</button>
      <button class="admin-button" type="button" id="mekaDocumentLink">Associer un document existant</button>
      <div id="mekaDocumentForm"></div>
      ${docs.length?docs.map(d=>`<article class="component"><h3>${escapeHTML(d.title)} (ID ${d.id})</h3>
      <p>${escapeHTML(d.description||'')} | ${escapeHTML(d.document_type||'OTHER')}</p>
      ${mekaDocumentFileURL(d.file_path)?`<a class="admin-button" href="${escapeHTML(mekaDocumentFileURL(d.file_path))}" target="_blank" rel="noopener noreferrer">Ouvrir</a>`:''}
      <button class="admin-button" data-doc-edit="${d.id}">Modifier</button>
      <button class="delete-engine-button" data-doc-unlink="${d.id}">Retirer l'association</button></article>`).join(''):emptyMessage('Aucun document associé à cet équipement.')}`;
    document.getElementById('mekaDocumentBack').onclick=()=>history.back();
    document.getElementById('mekaDocumentAdd').onclick=()=>showMekaDocumentForm(equipmentId);
    document.getElementById('mekaDocumentLink').onclick=()=>showMekaDocumentLinkForm(equipmentId);
    contentArea.querySelectorAll('[data-doc-edit]').forEach(b=>b.onclick=()=>showMekaDocumentForm(equipmentId,docs.find(d=>d.id===Number(b.dataset.docEdit))));
    contentArea.querySelectorAll('[data-doc-unlink]').forEach(b=>b.onclick=async()=>{
        const d=docs.find(x=>x.id===Number(b.dataset.docUnlink));
        if(!d||!confirm(`Retirer l'association avec ${d.title} ? Le document sera conservé.`))return;
        b.disabled=true;
        try{await adminRequest(`/admin/support-equipments/${equipmentId}/documents/${d.id}`,'DELETE');await showAdminEquipmentDocuments(equipmentId);}
        catch(e){alert(e.message);b.disabled=false;}
    });
}
async function mekaEquipmentEngineType(equipmentId) {
    const types=await apiGet('/functions');
    // Determine parent function via the public equipment list for each support function.
    const functions=Array.isArray(types)?types:[];
    for(const f of functions.filter(f=>f.function_type==='SUPPORT')){
        const items=await apiGet(`/support-equipments?function_id=${f.id}`,true);
        if(Array.isArray(items)&&items.some(x=>Number(x.id)===Number(equipmentId)))return Number(f.engine_type_id);
    }
    throw new Error("Type d'engin de l'équipement introuvable");
}
function showMekaDocumentForm(equipmentId,existing=null) {
    const container=document.getElementById('mekaDocumentForm');if(!container)return;
    container.innerHTML=`<form class="admin-function-form" id="mekaDocumentEditForm"><h3>${existing?'Modifier':'Ajouter'} un document</h3>
      <label>Titre <input name="title" maxlength="200" required value="${escapeHTML(existing?.title||'')}"></label>
      <label>Type <select name="document_type">${mekaDocumentOptions(existing?.document_type||'MANUAL')}</select></label>
      <label>Description <textarea name="description" maxlength="5000">${escapeHTML(existing?.description||'')}</textarea></label>
      <label>Nom du fichier (.pdf, .xls, .xlsx, .ppt, .pptx) <input name="file_name" required value="${escapeHTML(existing?.file_name||'')}"></label>
      <label>Chemin dans Cloudflare Pages (ex. /documents/notice.pdf) <input name="file_path" required value="${escapeHTML(existing?.file_path||'')}"></label>
      <button class="admin-button" type="submit">Enregistrer</button><button type="button" id="mekaDocCancel">Annuler</button><p role="status" id="mekaDocStatus"></p></form>`;
    document.getElementById('mekaDocCancel').onclick=()=>container.innerHTML='';
    document.getElementById('mekaDocumentEditForm').onsubmit=async event=>{
        event.preventDefault();const form=event.currentTarget,submit=form.querySelector('[type="submit"]');submit.disabled=true;
        const data=Object.fromEntries(new FormData(form));
        try{
            data.engine_type_id=existing?.engine_type_id||await mekaEquipmentEngineType(equipmentId);
            const result=await adminRequest(existing?`/admin/documents/${existing.id}`:'/admin/documents',existing?'PUT':'POST',data);
            if(!existing)await adminRequest(`/admin/support-equipments/${equipmentId}/documents`,'POST',{document_id:result.id});
            await showAdminEquipmentDocuments(equipmentId);
        }catch(e){document.getElementById('mekaDocStatus').textContent=e.message||'Enregistrement impossible';submit.disabled=false;}
    };
}
async function showMekaDocumentLinkForm(equipmentId){
    const container=document.getElementById('mekaDocumentForm');if(!container)return;
    try{
        const engineId=await mekaEquipmentEngineType(equipmentId);
        const response=await adminRequest(`/admin/documents?engine_type_id=${engineId}`);
        const docs=response.documents||[];
        container.innerHTML=`<form class="admin-function-form" id="mekaDocumentLinkForm"><h3>Associer un document</h3>
        <label>Document <select name="document_id" required>${docs.map(d=>`<option value="${d.id}">${escapeHTML(d.title)} (ID ${d.id})</option>`).join('')}</select></label>
        <button class="admin-button" type="submit" ${docs.length?'':'disabled'}>Associer</button><p id="mekaLinkStatus" role="status"></p></form>`;
        document.getElementById('mekaDocumentLinkForm').onsubmit=async event=>{
            event.preventDefault();const form=event.currentTarget,b=form.querySelector('button');b.disabled=true;
            try{await adminRequest(`/admin/support-equipments/${equipmentId}/documents`,'POST',{document_id:Number(form.elements.document_id.value)});await showAdminEquipmentDocuments(equipmentId);}
            catch(e){document.getElementById('mekaLinkStatus').textContent=e.message;b.disabled=false;}
        };
    }catch(e){container.textContent=e.message||'Liste indisponible';}
}

/* V1.17.0 - Documents des fonctions principales : GET, LINK, UNLINK. */
async function showAdminFunctionDocuments(functionId) {
    if (!await verifyAdminSession()) { location.hash='#/'; openAdminLogin(); return; }
    const response=await adminRequest(`/admin/functions/${functionId}/documents`);
    if (!response.success || !Array.isArray(response.documents) || !response.function) throw new Error('Réponse documentaire invalide');
    const docs=response.documents, fn=response.function;
    updateBreadcrumb([['Accueil','#/'],['Administration','#/admin'],['Fonctions',`#/admin/engines/${fn.engine_type_id}/functions`],['Documents']]);
    contentArea.innerHTML=`<h1>Documents de la fonction : ${escapeHTML(fn.name)} (ID ${functionId})</h1>
      <a class="admin-button" href="#/admin/engines/${fn.engine_type_id}/functions">Retour aux fonctions</a>
      <button class="admin-button" type="button" id="functionDocumentLink">Associer un document existant</button>
      <div id="functionDocumentForm"></div>
      ${docs.length ? docs.map(d=>`<article class="component"><h3>${escapeHTML(d.title)} (ID ${escapeHTML(d.id)})</h3>
      <p>${escapeHTML(d.description||'')} | ${escapeHTML(d.document_type||'OTHER')}</p>
      ${mekaDocumentFileURL(d.file_path)?`<a class="admin-button" href="${escapeHTML(mekaDocumentFileURL(d.file_path))}" target="_blank" rel="noopener noreferrer">Ouvrir</a>`:''}
      <button class="delete-engine-button" type="button" data-function-doc-unlink="${escapeHTML(d.id)}">Retirer l'association</button></article>`).join('') : emptyMessage('Aucun document associé à cette fonction.')}`;
    document.getElementById('functionDocumentLink').onclick=()=>showFunctionDocumentLinkForm(functionId,fn.engine_type_id,docs);
    contentArea.querySelectorAll('[data-function-doc-unlink]').forEach(button=>button.onclick=async()=>{
        const doc=docs.find(d=>Number(d.id)===Number(button.dataset.functionDocUnlink));
        if(!doc || !confirm(`Retirer l'association avec ${doc.title} ? Le document sera conservé.`)) return;
        button.disabled=true;
        try { await adminRequest(`/admin/functions/${functionId}/documents/${doc.id}`,'DELETE'); await showAdminFunctionDocuments(functionId); }
        catch(error) { alert(error.message); button.disabled=false; }
    });
}
async function showFunctionDocumentLinkForm(functionId,engineTypeId,associated) {
    const container=document.getElementById('functionDocumentForm'); if(!container)return;
    container.textContent='Chargement des documents...';
    try {
        const response=await adminRequest(`/admin/documents?engine_type_id=${engineTypeId}`);
        if(!response.success || !Array.isArray(response.documents))throw new Error('Liste documentaire invalide');
        const linked=new Set(associated.map(d=>Number(d.id)));
        const available=response.documents.filter(d=>!linked.has(Number(d.id)));
        container.innerHTML=`<form id="functionDocumentLinkForm" class="admin-function-form"><h3>Associer un document</h3>
          ${available.length?`<label>Document <select name="document_id" required>${available.map(d=>`<option value="${escapeHTML(d.id)}">${escapeHTML(d.title)} (ID ${escapeHTML(d.id)})</option>`).join('')}</select></label>`:emptyMessage('Aucun document disponible à associer.')}
          <button type="submit" class="admin-button" ${available.length?'':'disabled'}>Associer</button>
          <button type="button" id="cancelFunctionDocLink">Annuler</button><p id="functionDocStatus" role="status"></p></form>`;
        document.getElementById('cancelFunctionDocLink').onclick=()=>container.innerHTML='';
        document.getElementById('functionDocumentLinkForm').onsubmit=async event=>{
            event.preventDefault(); const form=event.currentTarget,button=form.querySelector('[type="submit"]');button.disabled=true;
            try { await adminRequest(`/admin/functions/${functionId}/documents`,'POST',{document_id:Number(form.elements.document_id.value)});await showAdminFunctionDocuments(functionId); }
            catch(error) { document.getElementById('functionDocStatus').textContent=error.message;button.disabled=false; }
        };
    } catch(error) { container.textContent=error.message||'Documents indisponibles'; }
}

/* V1.18.0 - Documents techniques des moteurs. */
async function showAdminMotorDocuments(motorId) {
    if (!await verifyAdminSession()) { location.hash='#/'; openAdminLogin(); return; }
    const response=await adminRequest(`/admin/motors/${motorId}/documents`);
    if(!response.success || !Array.isArray(response.documents) || !response.motor) throw new Error('Réponse documentaire invalide');
    const motor=response.motor,docs=response.documents;
    updateBreadcrumb([['Accueil','#/'],['Administration','#/admin'],['Moteurs',`#/admin/functions/${motor.function_id}/motors`],['Documents']]);
    contentArea.innerHTML=`<h1>Documents du moteur : ${escapeHTML(motor.name)} (ID ${motorId})</h1>
        <a class="admin-button" href="#/admin/functions/${motor.function_id}/motors">Retour aux moteurs</a>
        <button type="button" class="admin-button" id="motorDocumentLink">Associer un document existant</button>
        <div id="motorDocumentForm"></div>
        ${docs.length?docs.map(d=>`<article class="component"><h3>${escapeHTML(d.title)} (ID ${escapeHTML(d.id)})</h3>
          <p>${escapeHTML(d.description||'')} | ${escapeHTML(d.document_type||'OTHER')}</p>
          ${mekaDocumentFileURL(d.file_path)?`<a class="admin-button" href="${escapeHTML(mekaDocumentFileURL(d.file_path))}" target="_blank" rel="noopener noreferrer">Ouvrir</a>`:''}
          <button type="button" class="delete-engine-button" data-motor-doc-unlink="${escapeHTML(d.id)}">Retirer l'association</button></article>`).join(''):emptyMessage('Aucun document associé à ce moteur.')}`;
    document.getElementById('motorDocumentLink').onclick=()=>showMotorDocumentLinkForm(motorId,motor.engine_type_id,docs);
    contentArea.querySelectorAll('[data-motor-doc-unlink]').forEach(button=>button.onclick=async()=>{
        const doc=docs.find(d=>Number(d.id)===Number(button.dataset.motorDocUnlink));
        if(!doc || !confirm(`Retirer l'association avec ${doc.title} ? Le document sera conservé.`))return;
        button.disabled=true;
        try {await adminRequest(`/admin/motors/${motorId}/documents/${doc.id}`,'DELETE');await showAdminMotorDocuments(motorId);}
        catch(error){alert(error.message);button.disabled=false;}
    });
}
async function showMotorDocumentLinkForm(motorId,engineTypeId,associated) {
    const container=document.getElementById('motorDocumentForm');if(!container)return;
    container.textContent='Chargement des documents...';
    try {
        const response=await adminRequest(`/admin/documents?engine_type_id=${engineTypeId}`);
        if(!response.success || !Array.isArray(response.documents))throw new Error('Liste documentaire invalide');
        const linked=new Set(associated.map(d=>Number(d.id)));
        const available=response.documents.filter(d=>!linked.has(Number(d.id)));
        container.innerHTML=`<form id="motorDocumentLinkForm" class="admin-function-form"><h3>Associer un document</h3>
            ${available.length?`<label>Document <select name="document_id" required>${available.map(d=>`<option value="${escapeHTML(d.id)}">${escapeHTML(d.title)} (ID ${escapeHTML(d.id)})</option>`).join('')}</select></label>`:emptyMessage('Aucun document disponible à associer.')}
            <button type="submit" class="admin-button" ${available.length?'':'disabled'}>Associer</button>
            <button type="button" id="cancelMotorDocLink">Annuler</button><p id="motorDocStatus" role="status"></p></form>`;
        document.getElementById('cancelMotorDocLink').onclick=()=>container.innerHTML='';
        document.getElementById('motorDocumentLinkForm').onsubmit=async event=>{
            event.preventDefault();const form=event.currentTarget,button=form.querySelector('[type="submit"]');button.disabled=true;
            try {await adminRequest(`/admin/motors/${motorId}/documents`,'POST',{document_id:Number(form.elements.document_id.value)});await showAdminMotorDocuments(motorId);}
            catch(error){document.getElementById('motorDocStatus').textContent=error.message;button.disabled=false;}
        };
    } catch(error){container.textContent=error.message||'Documents indisponibles';}
}

/* V1.19.0 - Documents techniques des codeurs. */
async function showAdminEncoderDocuments(encoderId) {
    if(!await verifyAdminSession()){location.hash='#/';openAdminLogin();return;}
    const response=await adminRequest(`/admin/encoders/${encoderId}/documents`);
    if(!response.success || !Array.isArray(response.documents) || !response.encoder)throw new Error('Réponse documentaire invalide');
    const encoder=response.encoder,docs=response.documents;
    updateBreadcrumb([['Accueil','#/'],['Administration','#/admin'],['Codeurs',`#/admin/motors/${encoder.motor_id}/encoders`],['Documents']]);
    contentArea.innerHTML=`<h1>Documents du codeur : ${escapeHTML(encoder.name)} (ID ${encoderId})</h1>
      <a class="admin-button" href="#/admin/motors/${encoder.motor_id}/encoders">Retour aux codeurs</a>
      <button type="button" class="admin-button" id="encoderDocumentLink">Associer un document existant</button>
      <div id="encoderDocumentForm"></div>
      ${docs.length?docs.map(d=>`<article class="component"><h3>${escapeHTML(d.title)} (ID ${escapeHTML(d.id)})</h3>
        <p>${escapeHTML(d.description||'')} | ${escapeHTML(d.document_type||'OTHER')}</p>
        ${mekaDocumentFileURL(d.file_path)?`<a class="admin-button" href="${escapeHTML(mekaDocumentFileURL(d.file_path))}" target="_blank" rel="noopener noreferrer">Ouvrir</a>`:''}
        <button type="button" class="delete-engine-button" data-encoder-doc-unlink="${escapeHTML(d.id)}">Retirer l'association</button></article>`).join(''):emptyMessage('Aucun document associé à ce codeur.')}`;
    document.getElementById('encoderDocumentLink').onclick=()=>showEncoderDocumentLinkForm(encoderId,encoder.engine_type_id,docs);
    contentArea.querySelectorAll('[data-encoder-doc-unlink]').forEach(button=>button.onclick=async()=>{
        const doc=docs.find(d=>Number(d.id)===Number(button.dataset.encoderDocUnlink));
        if(!doc||!confirm(`Retirer l'association avec ${doc.title} ? Le document sera conservé.`))return;
        button.disabled=true;
        try{await adminRequest(`/admin/encoders/${encoderId}/documents/${doc.id}`,'DELETE');await showAdminEncoderDocuments(encoderId);}
        catch(error){alert(error.message);button.disabled=false;}
    });
}
async function showEncoderDocumentLinkForm(encoderId,engineTypeId,associated) {
    const container=document.getElementById('encoderDocumentForm');if(!container)return;
    container.textContent='Chargement des documents...';
    try{
        const response=await adminRequest(`/admin/documents?engine_type_id=${engineTypeId}`);
        if(!response.success||!Array.isArray(response.documents))throw new Error('Liste documentaire invalide');
        const linked=new Set(associated.map(d=>Number(d.id)));
        const available=response.documents.filter(d=>!linked.has(Number(d.id)));
        container.innerHTML=`<form id="encoderDocumentLinkForm" class="admin-function-form"><h3>Associer un document</h3>
          ${available.length?`<label>Document <select name="document_id" required>${available.map(d=>`<option value="${escapeHTML(d.id)}">${escapeHTML(d.title)} (ID ${escapeHTML(d.id)})</option>`).join('')}</select></label>`:emptyMessage('Aucun document disponible à associer.')}
          <button type="submit" class="admin-button" ${available.length?'':'disabled'}>Associer</button>
          <button type="button" id="cancelEncoderDocLink">Annuler</button><p id="encoderDocStatus" role="status"></p></form>`;
        document.getElementById('cancelEncoderDocLink').onclick=()=>container.innerHTML='';
        document.getElementById('encoderDocumentLinkForm').onsubmit=async event=>{
            event.preventDefault();const form=event.currentTarget,button=form.querySelector('[type="submit"]');button.disabled=true;
            try{await adminRequest(`/admin/encoders/${encoderId}/documents`,'POST',{document_id:Number(form.elements.document_id.value)});await showAdminEncoderDocuments(encoderId);}
            catch(error){document.getElementById('encoderDocStatus').textContent=error.message;button.disabled=false;}
        };
    }catch(error){container.textContent=error.message||'Documents indisponibles';}
}

/* V1.20.0 - Documents techniques des capteurs moteurs. */
async function showAdminMotorSensorDocuments(sensorId) {
    if(!await verifyAdminSession()){location.hash='#/';openAdminLogin();return;}
    const response=await adminRequest(`/admin/motor-sensors/${sensorId}/documents`);
    if(!response.success||!Array.isArray(response.documents)||!response.sensor)throw new Error('Réponse documentaire invalide');
    const sensor=response.sensor,docs=response.documents;
    updateBreadcrumb([['Accueil','#/'],['Administration','#/admin'],['Capteurs moteurs',`#/admin/motors/${sensor.motor_id}/motor-sensors`],['Documents']]);
    contentArea.innerHTML=`<h1>Documents du capteur moteur : ${escapeHTML(sensor.name)} (ID ${sensorId})</h1>
      <a class="admin-button" href="#/admin/motors/${sensor.motor_id}/motor-sensors">Retour aux capteurs moteurs</a>
      <button type="button" class="admin-button" id="motorSensorDocumentLink">Associer un document existant</button>
      <div id="motorSensorDocumentForm"></div>
      ${docs.length?docs.map(d=>`<article class="component"><h3>${escapeHTML(d.title)} (ID ${escapeHTML(d.id)})</h3>
        <p>${escapeHTML(d.description||'')} | ${escapeHTML(d.document_type||'OTHER')}</p>
        ${mekaDocumentFileURL(d.file_path)?`<a class="admin-button" href="${escapeHTML(mekaDocumentFileURL(d.file_path))}" target="_blank" rel="noopener noreferrer">Ouvrir</a>`:''}
        <button type="button" class="delete-engine-button" data-motor-sensor-doc-unlink="${escapeHTML(d.id)}">Retirer l'association</button></article>`).join(''):emptyMessage('Aucun document associé à ce capteur moteur.')}`;
    document.getElementById('motorSensorDocumentLink').onclick=()=>showMotorSensorDocumentLinkForm(sensorId,sensor.engine_type_id,docs);
    contentArea.querySelectorAll('[data-motor-sensor-doc-unlink]').forEach(button=>button.onclick=async()=>{
        const doc=docs.find(d=>Number(d.id)===Number(button.dataset.motorSensorDocUnlink));
        if(!doc||!confirm(`Retirer l'association avec ${doc.title} ? Le document sera conservé.`))return;
        button.disabled=true;
        try{await adminRequest(`/admin/motor-sensors/${sensorId}/documents/${doc.id}`,'DELETE');await showAdminMotorSensorDocuments(sensorId);}
        catch(error){alert(error.message);button.disabled=false;}
    });
}
async function showMotorSensorDocumentLinkForm(sensorId,engineTypeId,associated) {
    const container=document.getElementById('motorSensorDocumentForm');if(!container)return;
    container.textContent='Chargement des documents...';
    try{
        const response=await adminRequest(`/admin/documents?engine_type_id=${engineTypeId}`);
        if(!response.success||!Array.isArray(response.documents))throw new Error('Liste documentaire invalide');
        const linked=new Set(associated.map(d=>Number(d.id)));
        const available=response.documents.filter(d=>!linked.has(Number(d.id)));
        container.innerHTML=`<form id="motorSensorDocumentLinkForm" class="admin-function-form"><h3>Associer un document</h3>
          ${available.length?`<label>Document <select name="document_id" required>${available.map(d=>`<option value="${escapeHTML(d.id)}">${escapeHTML(d.title)} (ID ${escapeHTML(d.id)})</option>`).join('')}</select></label>`:emptyMessage('Aucun document disponible à associer.')}
          <button type="submit" class="admin-button" ${available.length?'':'disabled'}>Associer</button>
          <button type="button" id="cancelMotorSensorDocLink">Annuler</button><p id="motorSensorDocStatus" role="status"></p></form>`;
        document.getElementById('cancelMotorSensorDocLink').onclick=()=>container.innerHTML='';
        document.getElementById('motorSensorDocumentLinkForm').onsubmit=async event=>{
            event.preventDefault();const form=event.currentTarget,button=form.querySelector('[type="submit"]');button.disabled=true;
            try{await adminRequest(`/admin/motor-sensors/${sensorId}/documents`,'POST',{document_id:Number(form.elements.document_id.value)});await showAdminMotorSensorDocuments(sensorId);}
            catch(error){document.getElementById('motorSensorDocStatus').textContent=error.message;button.disabled=false;}
        };
    }catch(error){container.textContent=error.message||'Documents indisponibles';}
}

/* V1.21.0 - Documents techniques des fins de course moteurs. */
async function showAdminMotorLimitSwitchDocuments(limitSwitchId) {
    if(!await verifyAdminSession()){location.hash='#/';openAdminLogin();return;}
    const response=await adminRequest(`/admin/motor-limit-switches/${limitSwitchId}/documents`);
    if(!response.success||!Array.isArray(response.documents)||!response.limit_switch)throw new Error('Réponse documentaire invalide');
    const limitSwitch=response.limit_switch,docs=response.documents;
    updateBreadcrumb([['Accueil','#/'],['Administration','#/admin'],['Fins de course moteurs',`#/admin/motors/${limitSwitch.motor_id}/motor-limit-switches`],['Documents']]);
    contentArea.innerHTML=`<h1>Documents de la fin de course moteur : ${escapeHTML(limitSwitch.name)} (ID ${limitSwitchId})</h1>
      <a class="admin-button" href="#/admin/motors/${limitSwitch.motor_id}/motor-limit-switches">Retour aux fins de course moteurs</a>
      <button type="button" class="admin-button" id="motorLimitSwitchDocumentLink">Associer un document existant</button>
      <div id="motorLimitSwitchDocumentForm"></div>
      ${docs.length?docs.map(d=>`<article class="component"><h3>${escapeHTML(d.title)} (ID ${escapeHTML(d.id)})</h3>
        <p>${escapeHTML(d.description||'')} | ${escapeHTML(d.document_type||'OTHER')}</p>
        ${mekaDocumentFileURL(d.file_path)?`<a class="admin-button" href="${escapeHTML(mekaDocumentFileURL(d.file_path))}" target="_blank" rel="noopener noreferrer">Ouvrir</a>`:''}
        <button type="button" class="delete-engine-button" data-motor-limit-switch-doc-unlink="${escapeHTML(d.id)}">Retirer l'association</button></article>`).join(''):emptyMessage('Aucun document associé à ce fin de course moteur.')}`;
    document.getElementById('motorLimitSwitchDocumentLink').onclick=()=>showMotorLimitSwitchDocumentLinkForm(limitSwitchId,limitSwitch.engine_type_id,docs);
    contentArea.querySelectorAll('[data-motor-limit-switch-doc-unlink]').forEach(button=>button.onclick=async()=>{
        const doc=docs.find(d=>Number(d.id)===Number(button.dataset.motorLimitSwitchDocUnlink));
        if(!doc||!confirm(`Retirer l'association avec ${doc.title} ? Le document sera conservé.`))return;
        button.disabled=true;
        try{await adminRequest(`/admin/motor-limit-switches/${limitSwitchId}/documents/${doc.id}`,'DELETE');await showAdminMotorLimitSwitchDocuments(limitSwitchId);}
        catch(error){alert(error.message);button.disabled=false;}
    });
}
async function showMotorLimitSwitchDocumentLinkForm(limitSwitchId,engineTypeId,associated) {
    const container=document.getElementById('motorLimitSwitchDocumentForm');if(!container)return;
    container.textContent='Chargement des documents...';
    try{
        const response=await adminRequest(`/admin/documents?engine_type_id=${engineTypeId}`);
        if(!response.success||!Array.isArray(response.documents))throw new Error('Liste documentaire invalide');
        const linked=new Set(associated.map(d=>Number(d.id)));
        const available=response.documents.filter(d=>!linked.has(Number(d.id)));
        container.innerHTML=`<form id="motorLimitSwitchDocumentLinkForm" class="admin-function-form"><h3>Associer un document</h3>
          ${available.length?`<label>Document <select name="document_id" required>${available.map(d=>`<option value="${escapeHTML(d.id)}">${escapeHTML(d.title)} (ID ${escapeHTML(d.id)})</option>`).join('')}</select></label>`:emptyMessage('Aucun document disponible à associer.')}
          <button type="submit" class="admin-button" ${available.length?'':'disabled'}>Associer</button>
          <button type="button" id="cancelMotorLimitSwitchDocLink">Annuler</button><p id="motorLimitSwitchDocStatus" role="status"></p></form>`;
        document.getElementById('cancelMotorLimitSwitchDocLink').onclick=()=>container.innerHTML='';
        document.getElementById('motorLimitSwitchDocumentLinkForm').onsubmit=async event=>{
            event.preventDefault();const form=event.currentTarget,button=form.querySelector('[type="submit"]');button.disabled=true;
            try{await adminRequest(`/admin/motor-limit-switches/${limitSwitchId}/documents`,'POST',{document_id:Number(form.elements.document_id.value)});await showAdminMotorLimitSwitchDocuments(limitSwitchId);}
            catch(error){document.getElementById('motorLimitSwitchDocStatus').textContent=error.message;button.disabled=false;}
        };
    }catch(error){container.textContent=error.message||'Documents indisponibles';}
}


/* V1.23.0 - Administration des photos et outillages des compartiments. */
const MEKA_PHOTO_TYPES=['NAMEPLATE','GENERAL','DETAIL','DISASSEMBLY','ADJUSTMENT','TRAINING'];
const MEKA_PHOTO_LABELS=['Plaque signalétique','Vue générale','Détail','Démontage','Réglage','Formation'];
async function showAdminCompartmentAssets(compartmentId,kind) {
    if(!await verifyAdminSession()){location.hash='#/';openAdminLogin();return;}
    const response=await adminRequest(`/admin/motor-compartments/${compartmentId}/${kind}`);
    if(!response.success||!response.compartment||!Array.isArray(response[kind]))throw new Error('Liste indisponible');
    const compartment=response.compartment,items=response[kind],photos=kind==='photos';
    updateBreadcrumb([['Accueil','#/'],['Administration','#/admin'],['Compartiments',`#/admin/motors/${compartment.motor_id}/compartments`],[photos?'Photos':'Outillages']]);
    contentArea.innerHTML=`<h1>${photos?'Photos':'Outillages'} : ${escapeHTML(compartment.name)}</h1>
      <a class="admin-button" href="#/admin/motors/${compartment.motor_id}/compartments">Retour aux compartiments</a>
      <button type="button" class="admin-button" id="addCompartmentAsset">${photos?'Ajouter une photo':'Ajouter un outillage'}</button>
      <div id="compartmentAssetFormContainer"></div>
      ${items.length?items.map(item=>`<article class="component"><h3>${escapeHTML(photos?(item.title||'Photo'):item.name)} (ID ${escapeHTML(item.id)})</h3>
      <p>${escapeHTML(item.description||'')}</p><p>${escapeHTML(photos?item.photo_type:item.tool_type)}</p>
      ${photos?`<img src="${escapeHTML(item.file_path)}" alt="${escapeHTML(item.title||'Photo')}" loading="lazy" style="max-width:240px;max-height:180px;object-fit:contain">`:''}
      <button type="button" class="admin-button" data-asset-edit="${item.id}">Modifier</button>
      <button type="button" class="delete-engine-button" data-asset-delete="${item.id}">Supprimer</button></article>`).join(''):emptyMessage(photos?'Aucune photo associée à ce compartiment.':'Aucun outillage associé à ce compartiment.')}`;
    document.getElementById('addCompartmentAsset').onclick=()=>showCompartmentAssetForm(compartmentId,kind);
    contentArea.querySelectorAll('[data-asset-edit]').forEach(button=>button.onclick=()=>{
        const item=items.find(x=>Number(x.id)===Number(button.dataset.assetEdit));
        if(item)showCompartmentAssetForm(compartmentId,kind,item);
    });
    contentArea.querySelectorAll('[data-asset-delete]').forEach(button=>button.onclick=async()=>{
        const item=items.find(x=>Number(x.id)===Number(button.dataset.assetDelete));
        if(!item||!confirm(`Supprimer ${photos?'la référence photo':'l’outillage'} ${item.title||item.name||item.id} ?`))return;
        button.disabled=true;
        try{await adminRequest(`/admin/motor-compartments/${compartmentId}/${kind}/${item.id}`,'DELETE');await showAdminCompartmentAssets(compartmentId,kind);}
        catch(error){alert(error.message);button.disabled=false;}
    });
}
function showCompartmentAssetForm(compartmentId,kind,existing=null) {
    const photos=kind==='photos',container=document.getElementById('compartmentAssetFormContainer');if(!container)return;
    const types=photos?MEKA_PHOTO_TYPES:['DISASSEMBLY','ADJUSTMENT'];
    const labels=photos?MEKA_PHOTO_LABELS:['Démontage','Réglage'];
    const typeName=photos?'photo_type':'tool_type';
    container.innerHTML=`<form id="compartmentAssetForm" class="admin-function-form"><h3>${existing?'Modifier':'Ajouter'} ${photos?'une photo':'un outillage'}</h3>
      <label>${photos?'Titre':'Nom'} <input name="${photos?'title':'name'}" ${photos?'':'required'} maxlength="200" value="${escapeHTML(photos?(existing?.title||''):(existing?.name||''))}"></label>
      <label>Type <select name="${typeName}">${types.map((type,i)=>`<option value="${type}" ${existing?.[typeName]===type?'selected':''}>${labels[i]}</option>`).join('')}</select></label>
      ${photos?`<label>Chemin de l'image sur Cloudflare Pages (.jpg, .png, .webp) <input name="file_path" required maxlength="2000" placeholder="/photos/rtg/frein.jpg" value="${escapeHTML(existing?.file_path||'')}"></label>`:''}
      <label>Description <textarea name="description" maxlength="5000">${escapeHTML(existing?.description||'')}</textarea></label>
      <button type="submit" class="admin-button">Enregistrer</button><button type="button" id="cancelCompartmentAsset">Annuler</button><p id="compartmentAssetStatus" role="status"></p></form>`;
    document.getElementById('cancelCompartmentAsset').onclick=()=>container.innerHTML='';
    document.getElementById('compartmentAssetForm').onsubmit=async event=>{
        event.preventDefault();const form=event.currentTarget,button=form.querySelector('[type="submit"]');button.disabled=true;
        const body=Object.fromEntries(new FormData(form));
        try{await adminRequest(`/admin/motor-compartments/${compartmentId}/${kind}${existing?'/'+existing.id:''}`,existing?'PUT':'POST',body);await showAdminCompartmentAssets(compartmentId,kind);}
        catch(error){document.getElementById('compartmentAssetStatus').textContent=error.message;button.disabled=false;}
    };
}

async function renderRoute() {
    if (!contentArea) return;

    const hash =
        location.hash || "#/";

    const route = hash.startsWith("#/")
        ? hash.slice(2)
        : "";

    const parts =
        route.split("/").filter(Boolean);

    try {
        /* ACCUEIL */

        if (!parts.length) {
            showHome();
            return;
        }

        /* CATEGORIES */

        if (parts[0] === "category") {
            await loadCategory(parts[1]);
            return;
        }

        /* TYPE D'ENGIN */

        if (parts[0] === "engine") {
            const id = positiveId(parts[1]);

            if (!id) {
                throw new Error(
                    "Identifiant invalide"
                );
            }

            await loadEngine(id);
            return;
        }

        /* FONCTION */

        if (parts[0] === "function") {
            const id = positiveId(parts[1]);

            if (!id) {
                throw new Error(
                    "Identifiant invalide"
                );
            }

            await loadFunction(id);
            return;
        }

        /* MOTEUR PUBLIC */

        if (parts[0] === "motor") {
            const id = positiveId(parts[1]);

            if (!id) {
                throw new Error(
                    "Identifiant invalide"
                );
            }

            await loadMotor(id);
            return;
        }

        /* COMPOSANT */

        if (parts[0] === "component") {
            const type = parts[1];
            const id = positiveId(parts[2]);

            if (!id) {
                throw new Error(
                    "Composant invalide"
                );
            }

            await loadComponent(type, id);
            return;
        }

        /* EQUIPEMENT SUPPORT */

        if (
            parts[0] ===
            "support-equipment"
        ) {
            const id = positiveId(parts[1]);

            if (!id) {
                throw new Error(
                    "Équipement support invalide"
                );
            }

            await loadSupportEquipment(id);
            return;
        }

        /* ADMINISTRATION */

        if (parts[0] === "admin") {
            if(parts[1]==='motor-compartments' && ['photos','tools'].includes(parts[3]) && parts.length===4){
                const id=positiveId(parts[2]);if(!id)throw new Error('Compartiment invalide');
                await showAdminCompartmentAssets(id,parts[3]);return;
            }
            if(parts[1]==='motor-limit-switches' && parts[3]==='documents' && parts.length===4){
                const id=positiveId(parts[2]);if(!id)throw new Error('Fin de course moteur invalide');
                await showAdminMotorLimitSwitchDocuments(id);return;
            }
            if(parts[1]==='motor-sensors' && parts[3]==='documents' && parts.length===4){
                const id=positiveId(parts[2]);if(!id)throw new Error('Capteur moteur invalide');
                await showAdminMotorSensorDocuments(id);return;
            }
            if(parts[1]==='encoders' && parts[3]==='documents' && parts.length===4){
                const id=positiveId(parts[2]);if(!id)throw new Error('Codeur invalide');
                await showAdminEncoderDocuments(id);return;
            }
            if(parts[1]==='motors' && parts[3]==='documents' && parts.length===4){
                const id=positiveId(parts[2]);if(!id)throw new Error('Moteur invalide');
                await showAdminMotorDocuments(id);return;
            }
            if(parts[1]==='functions' && parts[3]==='documents' && parts.length===4){
                const id=positiveId(parts[2]);if(!id)throw new Error('Fonction invalide');
                await showAdminFunctionDocuments(id);return;
            }
            if(parts[1]==='support-equipments' && parts[3]==='documents' && parts.length===4){
                const id=positiveId(parts[2]);if(!id)throw new Error('Equipement invalide');
                await showAdminEquipmentDocuments(id);return;
            }

            if (parts[1] === "functions" && parts[3] === "limit-switches" && parts.length === 4) {
                const functionId=positiveId(parts[2]);
                if(!functionId) throw new Error("Identifiant de fonction invalide");
                await showAdminFunctionLimitSwitches(functionId);
                return;
            }
            if (parts[1] === "functions" && parts[3] === "support-equipments" && parts.length === 4) {
                const functionId=positiveId(parts[2]);
                if(!functionId) throw new Error("Identifiant de fonction invalide");
                await showAdminSupportEquipments(functionId);
                return;
            }
            if (parts[1] === "functions" && parts[3] === "sensors" && parts.length === 4) {
                const functionId=positiveId(parts[2]);
                if(!functionId) throw new Error("Identifiant de fonction invalide");
                await showAdminFunctionSensors(functionId);
                return;
            }

            if (parts[1] === "motors" && parts[3] === "compartments" && parts.length === 4) {
                const motorId = positiveId(parts[2]);
                if (!motorId) throw new Error("Identifiant moteur invalide");
                await showAdminMotorCompartments(motorId);
                return;
            }
            if (parts[1] === "motors" && parts[3] === "motor-limit-switches" && parts.length === 4) {
                const motorId = positiveId(parts[2]);
                if (!motorId) throw new Error("Identifiant moteur invalide");
                await showAdminMotorLimitSwitches(motorId);
                return;
            }
            if (parts[1] === "motors" && parts[3] === "motor-sensors" && parts.length === 4) {
                const motorId = positiveId(parts[2]);
                if (!motorId) throw new Error("Identifiant moteur invalide");
                await showAdminMotorSensors(motorId);
                return;
            }
            if (parts[1] === "motors" && parts[3] === "encoders" && parts.length === 4) {
                const motorId = positiveId(parts[2]);
                if (!motorId) throw new Error("Identifiant moteur invalide");
                await showAdminEncoders(motorId);
                return;
            }


            /* GESTION DES MOTEURS */

            if (
                parts[1] === "functions" &&
                parts[3] === "motors" &&
                parts.length === 4
            ) {
                const functionId =
                    positiveId(parts[2]);

                if (!functionId) {
                    throw new Error(
                        "Identifiant de fonction invalide"
                    );
                }

                await showAdminMotors(
                    functionId
                );

                return;
            }

            /* GESTION DES FONCTIONS */

            if (
                parts[1] === "engines" &&
                parts[3] === "functions" &&
                parts.length === 4
            ) {
                const engineId =
                    positiveId(parts[2]);

                if (!engineId) {
                    throw new Error(
                        "Identifiant d'engin invalide"
                    );
                }

                await showAdminFunctions(
                    engineId
                );

                return;
            }

            /* GESTION DES ENGINS */

            if (parts[1] === "engines") {
                await showAdminEngines();
                return;
            }

            /* JOURNAL */

            if (parts[1] === "activity") {
                await showAdminActivity();
                return;
            }

            /* TABLEAU DE BORD */

            await showAdminDashboard();
            return;
        }

        /* RECHERCHE */

        if (parts[0] === "search") {
            const query = decodeURIComponent(
                parts.slice(1).join("/")
            );

            await showSearch(query);
            return;
        }

        /* DOCUMENTS */

        if (parts[0] === "documents") {
            showDocuments();
            return;
        }

        /* FORMATIONS */

        if (parts[0] === "formations") {
            showTrainings();
            return;
        }

        /* A PROPOS */

        if (parts[0] === "apropos") {
            showAbout();
            return;
        }

        throw new Error(
            "Écran introuvable"
        );

    } catch (error) {
        renderError(error);
    }
}

/* ============================================================
   36. BOUTON ADMIN / SE DECONNECTER
   ============================================================ */

if (adminBtn) {
    adminBtn.addEventListener(
        "click",
        async () => {
            if (
                adminSessionToken &&
                !adminSessionIsExpired()
            ) {
                await logoutAdmin();
            } else {
                updateAdminHeaderButton();
                openAdminLogin();
            }
        }
    );
}

/* ============================================================
   37. BARRE DE RECHERCHE
   ============================================================ */

document.getElementById(
    "searchForm"
)?.addEventListener(
    "submit",
    event => {
        event.preventDefault();

        const input =
            document.getElementById(
                "searchInput"
            );

        if (!input) return;

        const query =
            input.value.trim();

        if (query) {
            location.hash =
                "#/search/" +
                encodeURIComponent(query);
        }
    }
);

/* ============================================================
   38. AGRANDISSEMENT DES PHOTOS
   ============================================================ */

document.addEventListener(
    "click",
    event => {
        const button =
            event.target.closest(
                "[data-photo]"
            );

        if (
            !button ||
            !photoModal
        ) {
            return;
        }

        const image =
            document.getElementById(
                "largePhoto"
            );

        const caption =
            document.getElementById(
                "photoCaption"
            );

        if (
            !image ||
            !caption
        ) {
            return;
        }

        image.src =
            button.dataset.photo;

        image.alt =
            button.dataset.caption ||
            "Photo technique";

        caption.textContent =
            button.dataset.caption || "";

        photoModal.showModal();
    }
);

/* ============================================================
   39. INITIALISATION
   ============================================================ */

window.addEventListener(
    "hashchange",
    renderRoute
);

updateAdminHeaderButton();

renderRoute();

/* ============================================================
   FIN DU FICHIER APP.JS

   MEKA RTG & STS
   FRONTEND V1.7.9 CORRIGE

   ============================================================ */
