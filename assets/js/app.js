/* =========================================================
   MEKA RTG & STS
   FRONTEND V1.6
   Cloudflare Pages + Worker + D1
   ========================================================= */

"use strict";

/* =========================================================
   CONFIGURATION
   ========================================================= */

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

/* =========================================================
   SESSION ADMINISTRATEUR
   ========================================================= */

let adminSessionToken = null;
let adminSessionExpiresAt = null;
let adminExpirationTimer = null;

let editingEngineId = null;

/* =========================================================
   UTILITAIRES
   ========================================================= */

function escapeHTML(value) {

    return String(value ?? "").replace(
        /[&<>"']/g,
        char => ({
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#39;"
        })[char]
    );

}

function positiveId(value) {

    const id = Number(value);

    return Number.isSafeInteger(id) && id > 0
        ? id
        : null;

}

async function apiGet(path, optional = false) {

    try {

        const response = await fetch(
            API_BASE + path,
            {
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

        const data = await response.json();

        if (!Array.isArray(data)) {
            throw new Error(
                "Réponse API inattendue"
            );
        }

        return data;

    } catch (error) {

        if (optional) {
            console.warn(path, error);
            return null;
        }

        throw error;
    }
}

function showLoading() {

    contentArea.innerHTML = `
        <section class="panel">
            <p>Chargement des données MEKA...</p>
        </section>
    `;
}

function emptyMessage(
    message = "Aucune donnée enregistrée."
) {

    return `
        <p class="empty">
            ${escapeHTML(message)}
        </p>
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

function createGroup(
    title,
    content,
    opened = false
) {

    return `
        <details
            class="detail-group"
            ${opened ? "open" : ""}
        >
            <summary>${escapeHTML(title)}</summary>
            <div class="group-body">
                ${content || emptyMessage()}
            </div>
        </details>
    `;
}

function createLink(
    href,
    title,
    subtitle = ""
) {

    return `
        <a
            href="${escapeHTML(href)}"
            class="tile"
        >
            <strong>${escapeHTML(title)}</strong>
            ${
                subtitle
                    ? `<small>${escapeHTML(subtitle)}</small>`
                    : ""
            }
        </a>
    `;
}

function updateBreadcrumb(items) {

    breadcrumb.innerHTML = items.map(
        ([label, href]) => {

            if (href) {
                return `
                    <a href="${escapeHTML(href)}">
                        ${escapeHTML(label)}
                    </a>
                `;
            }

            return `<span>${escapeHTML(label)}</span>`;

        }
    ).join('<span aria-hidden="true">›</span>');
}

/* =========================================================
   ACCUEIL
   ========================================================= */

function showHome() {

    updateBreadcrumb([["Accueil"]]);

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

/* =========================================================
   CATÉGORIES RTG / STS
   ========================================================= */

async function loadCategory(category) {

    const engines = await apiGet("/engines");

    const filtered = engines.filter(
        engine => engine.category === category
    );

    updateBreadcrumb([
        ["Accueil", "#/"],
        [category]
    ]);

    const cards = filtered.map(
        engine => createLink(
            `#/engine/${engine.id}`,
            engine.name,
            engine.manufacturer || ""
        )
    ).join("");

    contentArea.innerHTML = createPanel(
        `Types d'engins ${category}`,
        filtered.length
            ? `<div class="grid">${cards}</div>`
            : emptyMessage()
    );
}

/* =========================================================
   TYPE D'ENGIN
   ========================================================= */

async function loadEngine(engineId) {

    const [engines, functions] = await Promise.all([
        apiGet("/engines"),
        apiGet("/functions")
    ]);

    const engine = engines.find(
        item => Number(item.id) === engineId
    );

    if (!engine) {
        throw new Error("Type d'engin introuvable");
    }

    const engineFunctions = functions.filter(
        item =>
            Number(item.engine_type_id) === engineId
    );

    const primary = engineFunctions.filter(
        item => item.function_type === "PRIMARY"
    );

    const support = engineFunctions.filter(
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
                ${items.map(item => createLink(
                    `#/function/${item.id}/engine/${engineId}`,
                    item.name
                )).join("")}
            </div>
        `;
    }

    contentArea.innerHTML = `

        <h1>${escapeHTML(engine.name)}</h1>

        ${createPanel(
            "Informations générales",
            `
                <p>
                    ${escapeHTML(
                        engine.description ||
                        "Description non renseignée"
                    )}
                </p>

                <p class="muted">
                    Constructeur :
                    ${escapeHTML(
                        engine.manufacturer ||
                        "Non renseigné"
                    )}
                </p>
            `
        )}

        ${createPanel(
            "Fonctions principales",
            renderFunctions(primary)
        )}

        ${createPanel(
            "Fonctions support",
            renderFunctions(support)
        )}

        ${createPanel(
            "Documents et formations",
            `
                <p class="muted">
                    Les documents et formations
                    sont organisés par type d'engin.
                </p>
            `
        )}
    `;
}

/* =========================================================
   CHEMINS DES FICHIERS
   ========================================================= */

function getFilePath(path) {

    if (
        typeof path !== "string" ||
        !path.trim()
    ) {
        return null;
    }

    if (
        /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(path)
    ) {
        return null;
    }

    const cleanPath = path.replace(/^\/+/, "");
    const segments = cleanPath.split("/");

    if (
        segments.some(
            segment =>
                segment === ".." ||
                segment === "." ||
                !segment
        )
    ) {
        return null;
    }

    return "/" + segments
        .map(encodeURIComponent)
        .join("/");
}

/* =========================================================
   PHOTOS
   ========================================================= */

function renderPhotos(photos) {

    if (!photos || !photos.length) {
        return "";
    }

    const html = photos.map(photo => {

        const src = getFilePath(photo.file_path);

        if (!src) {
            return "";
        }

        const title =
            photo.photo_type === "NAMEPLATE"
                ? "Plaque signalétique"
                : photo.title || "Photo complémentaire";

        return `
            <button
                type="button"
                class="photo-button"
                data-photo="${escapeHTML(src)}"
                data-caption="${escapeHTML(title)}"
            >
                <img
                    src="${escapeHTML(src)}"
                    alt="${escapeHTML(title)}"
                    loading="lazy"
                >
                <span>${escapeHTML(title)}</span>
            </button>
        `;
    }).join("");

    return html
        ? `<div class="photos">${html}</div>`
        : "";
}

/* =========================================================
   DOCUMENTS PDF / EXCEL / POWERPOINT
   ========================================================= */

function getDocumentFormat(fileName) {

    const name = String(fileName || "").toLowerCase();

    if (name.endsWith(".pdf")) return "PDF";

    if (
        name.endsWith(".xls") ||
        name.endsWith(".xlsx")
    ) return "EXCEL";

    if (
        name.endsWith(".ppt") ||
        name.endsWith(".pptx")
    ) return "POWERPOINT";

    return "AUTRE";
}

function renderDocuments(documents) {

    if (!documents || !documents.length) {
        return emptyMessage("Aucun document associé.");
    }

    return `
        <div class="list-container">

            ${documents.map(document => {

                const path = getFilePath(
                    document.file_path
                );

                const format = getDocumentFormat(
                    document.file_name ||
                    document.file_path
                );

                return `
                    <article class="component">

                        <h4>
                            ${escapeHTML(document.title)}
                        </h4>

                        <p class="muted">
                            Format : ${format}
                        </p>

                        ${
                            document.description
                                ? `<p>${escapeHTML(
                                    document.description
                                )}</p>`
                                : ""
                        }

                        ${
                            path
                                ? `
                                    <a
                                        class="tile"
                                        href="${escapeHTML(path)}"
                                        target="_blank"
                                        rel="noopener noreferrer"
                                    >
                                        Ouvrir le document
                                    </a>

                                    <a
                                        class="tile"
                                        href="${escapeHTML(path)}"
                                        download
                                    >
                                        Télécharger
                                    </a>
                                `
                                : emptyMessage(
                                    "Fichier indisponible."
                                )
                        }

                    </article>
                `;
            }).join("")}

        </div>
    `;
}

/* =========================================================
   OUTILLAGE
   ========================================================= */

function renderToolPills(tools) {

    if (!tools || !tools.length) {
        return emptyMessage("Aucun outil renseigné.");
    }

    return tools.map(tool => {

        const type =
            tool.tool_type === "DISASSEMBLY"
                ? "Démontage"
                : "Réglage";

        return `
            <span class="pill">
                ${escapeHTML(type)} :
                ${escapeHTML(tool.name)}
            </span>
        `;
    }).join("");
}

function renderTools(tools) {

    if (!tools || !tools.length) {
        return "";
    }

    return `
        <div class="tool-list">
            <h4>Outillage de démontage et de réglage</h4>
            ${renderToolPills(tools)}
        </div>
    `;
}

/* =========================================================
   COMPOSANTS
   ========================================================= */

function renderComponent(
    item,
    componentType,
    photos,
    tools,
    additionalContent = ""
) {

    const componentPhotos = (photos || []).filter(
        photo =>
            photo.component_type === componentType &&
            Number(photo.component_id) === Number(item.id)
    );

    const componentTools = (tools || []).filter(
        tool =>
            tool.component_type === componentType &&
            Number(tool.component_id) === Number(item.id)
    );

    return `
        <article class="component">

            <h4>${escapeHTML(item.name)}</h4>

            ${
                item.description
                    ? `<p>${escapeHTML(item.description)}</p>`
                    : ""
            }

            ${renderPhotos(componentPhotos)}
            ${renderTools(componentTools)}
            ${additionalContent}

        </article>
    `;
}

function renderComponentList(
    items,
    type,
    photos,
    tools
) {

    if (!items || !items.length) {
        return emptyMessage();
    }

    return items.map(item =>
        renderComponent(
            item,
            type,
            photos,
            tools
        )
    ).join("");
}

/* =========================================================
   OUTILLAGE MOTEUR
   ========================================================= */

function renderMotorTooling(
    motor,
    compartments,
    photos,
    tools
) {

    const motorTools = (tools || []).filter(
        tool =>
            tool.component_type === "MOTOR" &&
            Number(tool.component_id) === Number(motor.id)
    );

    const compartmentTools = compartments.flatMap(
        compartment => (tools || []).filter(
            tool =>
                tool.component_type === "MOTOR_COMPARTMENT" &&
                Number(tool.component_id) ===
                Number(compartment.id)
        )
    );

    const uniqueTools = new Map();

    [...motorTools, ...compartmentTools].forEach(tool => {

        const key =
            tool.tool_type + "|" +
            String(tool.name).trim().toLowerCase();

        if (!uniqueTools.has(key)) {
            uniqueTools.set(key, tool);
        }
    });

    const generalTools = [...uniqueTools.values()];

    const compartmentsHTML = compartments.map(
        compartment => {

            const ownTools = (tools || []).filter(
                tool =>
                    tool.component_type === "MOTOR_COMPARTMENT" &&
                    Number(tool.component_id) ===
                    Number(compartment.id)
            );

            return createGroup(
                compartment.name,
                `
                    ${renderComponent(
                        compartment,
                        "MOTOR_COMPARTMENT",
                        photos,
                        []
                    )}

                    <h4>
                        Outils de démontage et de réglage
                    </h4>

                    ${renderToolPills(ownTools)}
                `
            );
        }
    ).join("");

    return createGroup(
        "Outillage",

        createGroup(
            "Outillage général du moteur",
            renderToolPills(generalTools),
            true
        )

        +

        createGroup(
            `Compartiments (${compartments.length})`,
            compartmentsHTML || emptyMessage()
        )
    );
}

/* =========================================================
   FONCTION PRINCIPALE
   ========================================================= */

async function loadPrimaryFunction(
    selectedFunction,
    engine
) {

    const functionId = selectedFunction.id;

    const [
        motors,
        functionSensors,
        functionLimits,
        photos,
        tools,
        documents
    ] = await Promise.all([

        apiGet(`/motors?function_id=${functionId}`),

        apiGet(
            `/function-sensors?function_id=${functionId}`,
            true
        ),

        apiGet(
            `/function-limit-switches?function_id=${functionId}`,
            true
        ),

        apiGet("/photos", true),

        apiGet("/tools", true),

        apiGet(
            `/documents?function_id=${functionId}`,
            true
        )
    ]);

    const motorDetails = await Promise.all(
        motors.map(async motor => {

            const [
                encoders,
                sensors,
                limits,
                compartments
            ] = await Promise.all([

                apiGet(`/encoders?motor_id=${motor.id}`),

                apiGet(`/motor-sensors?motor_id=${motor.id}`),

                apiGet(
                    `/motor-limit-switches?motor_id=${motor.id}`
                ),

                apiGet(
                    `/motor-compartments?motor_id=${motor.id}`,
                    true
                )
            ]);

            return {
                motor,
                encoders,
                sensors,
                limits,
                compartments: compartments || []
            };
        })
    );

    const motorCards = motorDetails.map(detail => {

        const motor = detail.motor;

        const motorPhotos = (photos || []).filter(
            photo =>
                photo.component_type === "MOTOR" &&
                Number(photo.component_id) === Number(motor.id)
        );

        return `
            <article class="component">

                <h4>${escapeHTML(motor.name)}</h4>

                <p>
                    ${escapeHTML(motor.description || "")}
                </p>

                ${renderPhotos(motorPhotos)}

                ${createGroup(
                    `Codeurs moteur (${detail.encoders.length})`,
                    renderComponentList(
                        detail.encoders,
                        "ENCODER",
                        photos,
                        tools
                    )
                )}

                ${createGroup(
                    `Capteurs moteur (${detail.sensors.length})`,
                    renderComponentList(
                        detail.sensors,
                        "MOTOR_SENSOR",
                        photos,
                        tools
                    )
                )}

                ${createGroup(
                    `Limit switch moteur (${detail.limits.length})`,
                    renderComponentList(
                        detail.limits,
                        "MOTOR_LIMIT_SWITCH",
                        photos,
                        tools
                    )
                )}

                ${renderMotorTooling(
                    motor,
                    detail.compartments,
                    photos,
                    tools
                )}

            </article>
        `;
    }).join("");

    contentArea.innerHTML = `

        <h1>
            Fonction : ${escapeHTML(selectedFunction.name)}
        </h1>

        <p class="muted">
            ${escapeHTML(engine.name)}
        </p>

        ${createGroup(
            `Moteurs (${motors.length})`,
            motorCards || emptyMessage(),
            true
        )}

        ${createGroup(
            "Capteurs",
            functionSensors === null
                ? emptyMessage("API indisponible.")
                : renderComponentList(
                    functionSensors,
                    "FUNCTION_SENSOR",
                    photos,
                    tools
                )
        )}

        ${createGroup(
            "Limit switch",
            functionLimits === null
                ? emptyMessage("API indisponible.")
                : renderComponentList(
                    functionLimits,
                    "FUNCTION_LIMIT_SWITCH",
                    photos,
                    tools
                )
        )}

        ${createGroup(
            "Documents associés",
            documents === null
                ? emptyMessage("API documentaire indisponible.")
                : renderDocuments(documents)
        )}
    `;
}

/* =========================================================
   FONCTION SUPPORT
   ========================================================= */

async function loadSupportFunction(
    selectedFunction,
    engine
) {

    const functionId = selectedFunction.id;

    const [equipments, photos] = await Promise.all([

        apiGet(
            `/support-equipments?function_id=${functionId}`,
            true
        ),

        apiGet("/photos", true)
    ]);

    let equipmentsHTML = "";

    if (equipments === null) {

        equipmentsHTML = emptyMessage(
            "API des équipements support indisponible."
        );

    } else if (!equipments.length) {

        equipmentsHTML = emptyMessage(
            "Aucun équipement ajouté pour cette fonction."
        );

    } else {

        const cards = await Promise.all(
            equipments.map(async equipment => {

                const documents = await apiGet(
                    `/support-equipment-documents?equipment_id=${equipment.id}`,
                    true
                );

                return renderComponent(
                    equipment,
                    "SUPPORT_EQUIPMENT",
                    photos,
                    [],

                    createGroup(
                        "Documents associés",

                        documents === null
                            ? emptyMessage(
                                "API documentaire indisponible."
                            )
                            : renderDocuments(documents)
                    )
                );
            })
        );

        equipmentsHTML = cards.join("");
    }

    contentArea.innerHTML = `

        <h1>
            Fonction : ${escapeHTML(selectedFunction.name)}
        </h1>

        <p class="muted">
            ${escapeHTML(engine.name)}
        </p>

        ${createGroup(
            `Équipements (${equipments?.length || 0})`,
            equipmentsHTML,
            true
        )}
    `;
}

/* =========================================================
   SÉLECTION D'UNE FONCTION
   ========================================================= */

async function loadFunction(
    functionId,
    engineId
) {

    const [engines, functions] = await Promise.all([
        apiGet("/engines"),
        apiGet("/functions")
    ]);

    const engine = engines.find(
        item => Number(item.id) === engineId
    );

    const selectedFunction = functions.find(
        item => Number(item.id) === functionId
    );

    if (!engine || !selectedFunction) {
        throw new Error("Fonction introuvable");
    }

    if (
        Number(selectedFunction.engine_type_id) !==
        engineId
    ) {
        throw new Error(
            "Cette fonction n'appartient pas à cet engin"
        );
    }

    updateBreadcrumb([
        ["Accueil", "#/"],
        [
            engine.category,
            `#/category/${engine.category}`
        ],
        [
            engine.name,
            `#/engine/${engineId}`
        ],
        [selectedFunction.name]
    ]);

    if (selectedFunction.function_type === "SUPPORT") {

        await loadSupportFunction(
            selectedFunction,
            engine
        );

    } else {

        await loadPrimaryFunction(
            selectedFunction,
            engine
        );
    }
}

/* =========================================================
   RECHERCHE
   ========================================================= */

async function searchMEKA(query) {

    const [engines, functions] = await Promise.all([
        apiGet("/engines"),
        apiGet("/functions")
    ]);

    const keyword = query.toLocaleLowerCase("fr");

    const foundEngines = engines.filter(
        engine =>
            [
                engine.name,
                engine.manufacturer,
                engine.description
            ].some(
                value =>
                    String(value || "")
                        .toLocaleLowerCase("fr")
                        .includes(keyword)
            )
    );

    const foundFunctions = functions.filter(
        item =>
            [
                item.name,
                item.engine_name
            ].some(
                value =>
                    String(value || "")
                        .toLocaleLowerCase("fr")
                        .includes(keyword)
            )
    );

    updateBreadcrumb([
        ["Accueil", "#/"],
        ["Recherche"]
    ]);

    const engineResults = foundEngines.map(
        engine => createLink(
            `#/engine/${engine.id}`,
            engine.name,
            "Type d'engin"
        )
    ).join("");

    const functionResults = foundFunctions.map(item => {

        const engine = engines.find(
            e =>
                Number(e.id) ===
                Number(item.engine_type_id)
        );

        if (!engine) return "";

        return createLink(
            `#/function/${item.id}/engine/${engine.id}`,
            item.name,
            `Fonction de ${engine.name}`
        );
    }).join("");

    contentArea.innerHTML = createPanel(
        `Recherche : ${query}`,
        `
            <div class="grid">
                ${
                    engineResults + functionResults ||
                    emptyMessage("Aucun résultat")
                }
            </div>
        `
    );
}

/* =========================================================
   SESSION ADMINISTRATEUR
   ========================================================= */

function clearAdminSession() {

    adminSessionToken = null;
    adminSessionExpiresAt = null;

    if (adminExpirationTimer) {
        clearTimeout(adminExpirationTimer);
        adminExpirationTimer = null;
    }
}

function adminSessionIsExpired() {

    if (!adminSessionExpiresAt) return true;

    return Date.now() >=
        Date.parse(adminSessionExpiresAt);
}

async function verifyAdminSession() {

    if (
        !adminSessionToken ||
        adminSessionIsExpired()
    ) {
        clearAdminSession();
        return false;
    }

    try {

        const response = await fetch(
            API_BASE + "/admin/session",
            {
                headers: {
                    Authorization:
                        "Bearer " + adminSessionToken
                },
                cache: "no-store"
            }
        );

        const result = await response.json();

        if (
            !response.ok ||
            !result.authenticated
        ) {
            clearAdminSession();
            return false;
        }

        adminSessionExpiresAt = result.expires_at;

        return true;

    } catch (error) {

        console.error(
            "Vérification de session impossible",
            error
        );

        return false;
    }
}

function scheduleAdminExpiration() {

    if (adminExpirationTimer) {
        clearTimeout(adminExpirationTimer);
    }

    const remaining =
        Date.parse(adminSessionExpiresAt) - Date.now();

    if (!Number.isFinite(remaining) || remaining <= 0) {
        handleAdminExpiration();
        return;
    }

    adminExpirationTimer = setTimeout(
        handleAdminExpiration,
        Math.min(remaining, 3600000)
    );
}

function handleAdminExpiration() {

    clearAdminSession();

    if (location.hash.startsWith("#/admin")) {
        location.hash = "#/";
    }

    alert(
        "Votre session administrateur a expiré."
    );
}

/* =========================================================
   FORMULAIRE DE CONNEXION
   ========================================================= */

function openAdminLogin() {

    if (!adminModal) return;

    adminModal.innerHTML = `

        <div class="admin-login">

            <h2>Espace administrateur</h2>

            <p>
                Saisissez votre mot de passe.
            </p>

            <form id="adminLoginForm">

                <label for="adminPassword">
                    Mot de passe
                </label>

                <input
                    type="password"
                    id="adminPassword"
                    autocomplete="current-password"
                    maxlength="256"
                    required
                >

                <div class="admin-login-actions">

                    <button
                        type="submit"
                        id="adminLoginSubmit"
                    >
                        Se connecter
                    </button>

                    <button
                        type="button"
                        id="adminLoginCancel"
                    >
                        Annuler
                    </button>

                </div>

                <p
                    id="adminLoginMessage"
                    role="status"
                    aria-live="polite"
                ></p>

            </form>

        </div>
    `;

    adminModal.showModal();

    document.getElementById("adminLoginCancel")
        .addEventListener("click", () => {
            adminModal.close();
        });

    document.getElementById("adminLoginForm")
        .addEventListener(
            "submit",
            handleAdminLogin
        );

    document.getElementById("adminPassword").focus();
}

async function handleAdminLogin(event) {

    event.preventDefault();

    const passwordInput =
        document.getElementById("adminPassword");

    const message =
        document.getElementById("adminLoginMessage");

    const button =
        document.getElementById("adminLoginSubmit");

    button.disabled = true;
    button.textContent = "Connexion...";

    try {

        const response = await fetch(
            API_BASE + "/admin/login",
            {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    password: passwordInput.value
                }),
                cache: "no-store"
            }
        );

        passwordInput.value = "";

        const result = await response.json();

        if (!response.ok || !result.success) {
            throw new Error(
                result.error || "Connexion impossible"
            );
        }

        adminSessionToken = result.token;
        adminSessionExpiresAt = result.expires_at;

        if (!await verifyAdminSession()) {
            throw new Error(
                "Session non vérifiée"
            );
        }

        scheduleAdminExpiration();

        adminModal.close();

        location.hash = "#/admin";

        await renderRoute();

    } catch (error) {

        clearAdminSession();

        message.textContent = error.message;
        message.style.color = "#B42318";

        button.disabled = false;
        button.textContent = "Se connecter";
    }
}

/* =========================================================
   DÉCONNEXION
   ========================================================= */

async function logoutAdmin() {

    if (!adminSessionToken) {
        clearAdminSession();
        location.hash = "#/";
        return;
    }

    try {

        const response = await fetch(
            API_BASE + "/admin/logout",
            {
                method: "POST",
                headers: {
                    Authorization:
                        "Bearer " + adminSessionToken
                },
                cache: "no-store"
            }
        );

        if (!response.ok) {
            throw new Error(
                "Déconnexion non confirmée"
            );
        }

        clearAdminSession();

        location.hash = "#/";
        showHome();

    } catch (error) {

        alert(error.message);
    }
}

/* =========================================================
   REQUÊTES ADMINISTRATEUR
   ========================================================= */

async function adminRequest(
    path,
    method,
    data = null
) {

    if (!await verifyAdminSession()) {
        throw new Error(
            "Session expirée. Reconnectez-vous."
        );
    }

    const options = {
        method,
        headers: {
            Authorization:
                "Bearer " + adminSessionToken,
            "Content-Type": "application/json"
        },
        cache: "no-store"
    };

    if (data !== null) {
        options.body = JSON.stringify(data);
    }

    const response = await fetch(
        API_BASE + path,
        options
    );

    const result = await response.json();

    if (!response.ok) {
        throw new Error(
            result.error || "Opération impossible"
        );
    }

    return result;
}

/* =========================================================
   TABLEAU DE BORD ADMINISTRATEUR
   ========================================================= */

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

    const modules = [
        ["Types d'engins", "Gestion des RTG et STS"],
        ["Fonctions", "Fonctions principales et support"],
        ["Moteurs et composants", "Gestion des composants"],
        ["Équipements support", "Gestion des équipements"],
        ["Photos et documents", "Gestion documentaire"],
        ["Formations", "Gestion des formations"],
        ["Journal d'activité", "Historique des opérations"]
    ];

    contentArea.innerHTML = `

        <h1>Espace administrateur</h1>

        <p class="muted">
            Session administrateur active.
        </p>

        ${createPanel(
            "Tableau de bord",
            `
                <div class="grid">

                    ${modules.map(
                        ([title, description]) => `

                            <button
                                type="button"
                                class="tile"
                                data-admin-module="${escapeHTML(title)}"
                            >

                                <strong>
                                    ${escapeHTML(title)}
                                </strong>

                                <small>
                                    ${escapeHTML(description)}
                                </small>

                            </button>

                        `
                    ).join("")}

                </div>
            `
        )}

        ${createPanel(
            "Session",
            `
                <p>
                    Vous êtes connecté en tant
                    qu'administrateur.
                </p>

                <button
                    type="button"
                    id="adminLogoutBtn"
                    class="admin-button"
                >
                    Déconnexion
                </button>
            `
        )}
    `;

    document.getElementById("adminLogoutBtn")
        .addEventListener("click", logoutAdmin);

    contentArea.querySelectorAll(
        "[data-admin-module]"
    ).forEach(button => {

        button.addEventListener("click", () => {

            if (
                button.dataset.adminModule ===
                "Types d'engins"
            ) {

                location.hash = "#/admin/engines";

            } else {

                alert(
                    "Ce module sera activé prochainement."
                );
            }
        });
    });
}

/* =========================================================
   MODULE TYPES D'ENGINS
   ========================================================= */

async function showAdminEngines() {

    if (!await verifyAdminSession()) {
        throw new Error("Session expirée");
    }

    editingEngineId = null;

    const engines = await apiGet("/engines");

    updateBreadcrumb([
        ["Accueil", "#/"],
        ["Espace administrateur", "#/admin"],
        ["Types d'engins"]
    ]);

    contentArea.innerHTML = `

        <h1>Gestion des types d'engins</h1>

        <p class="muted">
            Ajouter ou modifier les types RTG et STS.
        </p>

        ${createPanel(
            "Types enregistrés",
            engines.length
                ? `
                    <div class="list-container">

                        ${engines.map(engine => `

                            <article class="component">

                                <h4>
                                    ${escapeHTML(engine.name)}
                                </h4>

                                <p>
                                    Catégorie :
                                    ${escapeHTML(engine.category)}
                                </p>

                                <p>
                                    Constructeur :
                                    ${escapeHTML(
                                        engine.manufacturer ||
                                        "Non renseigné"
                                    )}
                                </p>

                                <button
                                    type="button"
                                    class="admin-button"
                                    data-edit-engine="${engine.id}"
                                >
                                    Modifier
                                </button>

                            </article>

                        `).join("")}

                    </div>
                `
                : emptyMessage()
        )}

        ${createPanel(
            "Ajouter ou modifier un type d'engin",
            `
                <form id="adminEngineForm">

                    <label for="engineCategory">
                        Catégorie *
                    </label>

                    <select
                        id="engineCategory"
                        required
                    >
                        <option value="RTG">RTG</option>
                        <option value="STS">STS</option>
                    </select>

                    <label for="engineName">
                        Nom *
                    </label>

                    <input
                        id="engineName"
                        maxlength="120"
                        required
                    >

                    <label for="engineManufacturer">
                        Constructeur
                    </label>

                    <input
                        id="engineManufacturer"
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
                        rows="4"
                        maxlength="5000"
                    ></textarea>

                    <div class="admin-login-actions">

                        <button
                            type="submit"
                            id="saveEngineBtn"
                            class="admin-button"
                        >
                            Enregistrer
                        </button>

                        <button
                            type="button"
                            id="cancelEngineBtn"
                        >
                            Annuler
                        </button>

                    </div>

                    <p
                        id="engineFormMessage"
                        role="status"
                        aria-live="polite"
                    ></p>

                </form>
            `
        )}

        <a href="#/admin" class="tile">
            Retour au tableau de bord
        </a>
    `;

    contentArea.querySelectorAll(
        "[data-edit-engine]"
    ).forEach(button => {

        button.addEventListener("click", () => {

            const id = Number(
                button.dataset.editEngine
            );

            const engine = engines.find(
                item => Number(item.id) === id
            );

            if (!engine) return;

            editingEngineId = id;

            document.getElementById(
                "engineCategory"
            ).value = engine.category;

            document.getElementById(
                "engineName"
            ).value = engine.name;

            document.getElementById(
                "engineManufacturer"
            ).value = engine.manufacturer || "";

            document.getElementById(
                "engineArrivalYear"
            ).value = engine.arrival_year || "";

            document.getElementById(
                "engineDescription"
            ).value = engine.description || "";

            document.getElementById(
                "saveEngineBtn"
            ).textContent = "Enregistrer les modifications";

            document.getElementById(
                "adminEngineForm"
            ).scrollIntoView({
                behavior: "smooth",
                block: "center"
            });
        });
    });

    document.getElementById("adminEngineForm")
        .addEventListener(
            "submit",
            saveAdminEngine
        );

    document.getElementById("cancelEngineBtn")
        .addEventListener("click", () => {

            editingEngineId = null;

            document.getElementById(
                "adminEngineForm"
            ).reset();

            document.getElementById(
                "saveEngineBtn"
            ).textContent = "Enregistrer";

            document.getElementById(
                "engineFormMessage"
            ).textContent = "";
        });
}

/* =========================================================
   ENREGISTRER UN TYPE D'ENGIN
   ========================================================= */

async function saveAdminEngine(event) {

    event.preventDefault();

    const message =
        document.getElementById("engineFormMessage");

    const button =
        document.getElementById("saveEngineBtn");

    const arrivalValue =
        document.getElementById("engineArrivalYear").value;

    const data = {

        category:
            document.getElementById("engineCategory").value,

        name:
            document.getElementById("engineName")
                .value.trim(),

        manufacturer:
            document.getElementById("engineManufacturer")
                .value.trim(),

        arrival_year:
            arrivalValue ? Number(arrivalValue) : null,

        description:
            document.getElementById("engineDescription")
                .value.trim()
    };

    if (!data.name) {

        message.textContent =
            "Le nom est obligatoire.";

        return;
    }

    button.disabled = true;
    message.textContent = "Enregistrement...";

    const isEditing = editingEngineId !== null;

    try {

        await adminRequest(
            isEditing
                ? `/admin/engines/${editingEngineId}`
                : "/admin/engines",

            isEditing ? "PUT" : "POST",

            data
        );

        await showAdminEngines();

        const confirmation =
            document.getElementById("engineFormMessage");

        if (confirmation) {

            confirmation.textContent = isEditing
                ? "Modifications enregistrées."
                : "Type d'engin ajouté avec succès.";

            confirmation.style.color = "#247A35";
        }

    } catch (error) {

        message.textContent = error.message;
        message.style.color = "#B42318";

        button.disabled = false;
    }
}

/* =========================================================
   ROUTEUR
   ========================================================= */

async function renderRoute() {

    showLoading();

    let path = "";

    try {
        path = decodeURIComponent(
            location.hash.slice(2) || ""
        );
    } catch {
        path = "";
    }

    const parts = path.split("/");

    try {

        if (!parts[0]) {
            showHome();
            return;
        }

        if (
            parts[0] === "category" &&
            ["RTG", "STS"].includes(parts[1])
        ) {
            await loadCategory(parts[1]);
            return;
        }

        if (
            parts[0] === "engine" &&
            positiveId(parts[1])
        ) {
            await loadEngine(
                positiveId(parts[1])
            );
            return;
        }

        if (
            parts[0] === "function" &&
            positiveId(parts[1]) &&
            parts[2] === "engine" &&
            positiveId(parts[3])
        ) {
            await loadFunction(
                positiveId(parts[1]),
                positiveId(parts[3])
            );
            return;
        }

        if (
            parts[0] === "admin" &&
            parts[1] === "engines"
        ) {
            await showAdminEngines();
            return;
        }

        if (parts[0] === "admin") {
            await showAdminDashboard();
            return;
        }

        if (
            parts[0] === "search" &&
            parts[1]
        ) {
            await searchMEKA(
                parts.slice(1).join("/")
            );
            return;
        }

        const modules = {

            documents: [
                "Documents",
                "Les documents sont organisés par type d'engin."
            ],

            formations: [
                "Formations",
                "Module Formations en cours de développement."
            ],

            apropos: [
                "À propos",
                "MEKA : plateforme de connaissances techniques RTG et STS."
            ]
        };

        if (modules[parts[0]]) {

            const [title, description] =
                modules[parts[0]];

            updateBreadcrumb([
                ["Accueil", "#/"],
                [title]
            ]);

            contentArea.innerHTML =
                createPanel(
                    title,
                    `<p>${escapeHTML(description)}</p>`
                );

            return;
        }

        throw new Error("Écran introuvable");

    } catch (error) {

        console.error("MEKA :", error);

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
}

/* =========================================================
   BOUTON ADMIN
   ========================================================= */

document.getElementById("adminBtn")
    ?.addEventListener("click", async () => {

        if (await verifyAdminSession()) {
            location.hash = "#/admin";
            await renderRoute();
        } else {
            openAdminLogin();
        }
    });

/* =========================================================
   RECHERCHE
   ========================================================= */

document.getElementById("searchForm")
    ?.addEventListener("submit", event => {

        event.preventDefault();

        const query =
            document.getElementById("searchInput")
                .value.trim();

        if (query) {
            location.hash =
                "#/search/" + encodeURIComponent(query);
        }
    });

/* =========================================================
   AGRANDISSEMENT DES PHOTOS
   ========================================================= */

document.addEventListener("click", event => {

    const button = event.target.closest("[data-photo]");

    if (!button) return;

    const image =
        document.getElementById("largePhoto");

    const caption =
        document.getElementById("photoCaption");

    if (!photoModal || !image || !caption) return;

    image.src = button.dataset.photo;

    image.alt =
        button.dataset.caption || "Photo technique";

    caption.textContent =
        button.dataset.caption || "";

    photoModal.showModal();
});

/* =========================================================
   NAVIGATION ET DÉMARRAGE
   ========================================================= */

window.addEventListener(
    "hashchange",
    renderRoute
);

renderRoute();
