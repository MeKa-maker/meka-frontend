/* =====================================================
   MEKA RTG & STS
   FRONTEND V1.1
   Navigation par écrans
   Cloudflare Pages + Worker + D1
   ===================================================== */

"use strict";

/* =====================================================
   CONFIGURATION API
   ===================================================== */

const API_BASE =
    "https://meka-rtg-sts.kauljeancharles.workers.dev";

const contentArea =
    document.getElementById("contentArea");

const breadcrumb =
    document.getElementById("breadcrumb");

/* =====================================================
   UTILITAIRES
   ===================================================== */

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
                }
            }
        );

        if (!response.ok) {

            throw new Error(
                `Erreur API ${path} : ${response.status}`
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

            console.warn(
                "Module indisponible :",
                path,
                error
            );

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

            <h2>
                ${escapeHTML(title)}
            </h2>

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

            <summary>
                ${escapeHTML(title)}
            </summary>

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

            <strong>
                ${escapeHTML(title)}
            </strong>

            ${
                subtitle
                    ? `<small>${escapeHTML(subtitle)}</small>`
                    : ""
            }

        </a>
    `;

}

/* =====================================================
   FIL D'ARIANE
   ===================================================== */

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

            return `
                <span>
                    ${escapeHTML(label)}
                </span>
            `;

        }
    ).join(
        '<span aria-hidden="true">›</span>'
    );

}

/* =====================================================
   ACCUEIL
   ===================================================== */

function showHome() {

    updateBreadcrumb([
        ["Accueil"]
    ]);

    contentArea.innerHTML = `

        <section class="hero">

            <h1>
                MEKA RTG & STS
            </h1>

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

                <span>
                    Rubber Tyred Gantry
                </span>

            </a>

            <a
                href="#/category/STS"
                class="hero-card sts"
            >

                <strong>STS</strong>

                <span>
                    Ship To Shore
                </span>

            </a>

        </section>
    `;

}

/* =====================================================
   CATÉGORIES RTG / STS
   ===================================================== */

async function loadCategory(category) {

    const engines = await apiGet(
        "/engines"
    );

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

            ? `
                <div class="grid">
                    ${cards}
                </div>
            `

            : emptyMessage()

    );

}

/* =====================================================
   TYPE D'ENGIN
   ===================================================== */

async function loadEngine(engineId) {

    const [
        engines,
        functions
    ] = await Promise.all([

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

    const engineFunctions = functions.filter(
        item =>

            Number(item.engine_type_id) === engineId

            ||

            (
                item.engine_type_id == null &&
                item.engine_name === engine.name
            )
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

        <h1>
            ${escapeHTML(engine.name)}
        </h1>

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
                    Les documents seront filtrés
                    par type d'engin lorsque
                    les APIs documentaires
                    seront disponibles.
                </p>
            `
        )}
    `;

}

/* =====================================================
   GESTION DES PHOTOS
   ===================================================== */

function getPhotoPath(path) {

    if (
        typeof path !== "string" ||
        !path.trim()
    ) {

        return null;

    }

    // Refuser les URL externes et protocoles.
    if (
        /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(path)
    ) {

        return null;

    }

    const cleanPath = path.replace(
        /^\/+/,
        ""
    );

    // Empêcher la navigation vers un dossier parent.
    if (
        cleanPath.split("/").includes("..")
    ) {

        return null;

    }

    return "/" + cleanPath
        .split("/")
        .map(encodeURIComponent)
        .join("/");

}

function renderPhotos(photos) {

    if (!photos || !photos.length) {

        return "";

    }

    const html = photos.map(photo => {

        const src = getPhotoPath(
            photo.file_path
        );

        if (!src) {

            return "";

        }

        const title =

            photo.photo_type === "NAMEPLATE"

                ? "Plaque signalétique"

                : photo.title ||
                  "Photo complémentaire";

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

                <span>
                    ${escapeHTML(title)}
                </span>

            </button>
        `;

    }).join("");

    return html

        ? `
            <div class="photos">
                ${html}
            </div>
        `

        : "";

}

/* =====================================================
   OUTILLAGE
   ===================================================== */

function renderTools(tools) {

    if (!tools || !tools.length) {

        return "";

    }

    return `

        <div class="tool-list">

            <h4>
                Outils de démontage et de réglage
            </h4>

            ${tools.map(tool => {

                const type =

                    tool.tool_type === "DISASSEMBLY"

                        ? "Démontage"

                        : "Réglage";

                return `

                    <span class="pill">

                        ${escapeHTML(type)}

                        :

                        ${escapeHTML(tool.name)}

                    </span>

                `;

            }).join("")}

        </div>
    `;

}

/* =====================================================
   FICHE COMPOSANT
   ===================================================== */

function renderComponent(
    item,
    componentType,
    photos,
    tools,
    additionalContent = ""
) {

    const componentPhotos = (
        photos || []
    ).filter(

        photo =>

            photo.component_type === componentType

            &&

            Number(photo.component_id) ===
            Number(item.id)

    );

    const componentTools = (
        tools || []
    ).filter(

        tool =>

            tool.component_type === componentType

            &&

            Number(tool.component_id) ===
            Number(item.id)

    );

    return `

        <article class="component">

            <h4>
                ${escapeHTML(item.name)}
            </h4>

            ${
                item.description

                    ? `
                        <p>
                            ${escapeHTML(
                                item.description
                            )}
                        </p>
                    `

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
    componentType,
    photos,
    tools
) {

    if (!items.length) {

        return emptyMessage();

    }

    return items.map(
        item => renderComponent(

            item,

            componentType,

            photos,

            tools

        )
    ).join("");

}

/* =====================================================
   ÉCRAN FONCTION
   ===================================================== */

async function loadFunction(
    functionId,
    engineId
) {

    const [
        engines,
        functions,
        motors
    ] = await Promise.all([

        apiGet("/engines"),

        apiGet("/functions"),

        apiGet(
            `/motors?function_id=${functionId}`
        )

    ]);

    const engine = engines.find(
        item => Number(item.id) === engineId
    );

    const selectedFunction = functions.find(
        item => Number(item.id) === functionId
    );

    if (
        !engine ||
        !selectedFunction
    ) {

        throw new Error(
            "Fonction introuvable"
        );

    }

    if (
        selectedFunction.engine_type_id != null &&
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

    /* =====================================
       CHARGEMENT DES DONNÉES
       ===================================== */

    const [
        functionSensors,
        functionLimits,
        photos,
        tools,
        compartments,
        ...motorDetails
    ] = await Promise.all([

        apiGet(
            `/function-sensors?function_id=${functionId}`,
            true
        ),

        apiGet(
            `/function-limit-switches?function_id=${functionId}`,
            true
        ),

        apiGet(
            "/photos",
            true
        ),

        apiGet(
            "/tools",
            true
        ),

        apiGet(
            "/motor-compartments",
            true
        ),

        ...motors.map(async motor => {

            const [
                encoders,
                sensors,
                limits
            ] = await Promise.all([

                apiGet(
                    `/encoders?motor_id=${motor.id}`
                ),

                apiGet(
                    `/motor-sensors?motor_id=${motor.id}`
                ),

                apiGet(
                    `/motor-limit-switches?motor_id=${motor.id}`
                )

            ]);

            return {

                motor,

                encoders,

                sensors,

                limits

            };

        })

    ]);

    /* =====================================
       COMPOSANTS DES MOTEURS
       ===================================== */

    const allEncoders = motorDetails.flatMap(
        detail => detail.encoders.map(
            item => ({

                ...item,

                motorName: detail.motor.name

            })
        )
    );

    const allSensors = motorDetails.flatMap(
        detail => detail.sensors.map(
            item => ({

                ...item,

                motorName: detail.motor.name

            })
        )
    );

    const allLimits = motorDetails.flatMap(
        detail => detail.limits.map(
            item => ({

                ...item,

                motorName: detail.motor.name

            })
        )
    );

    /* =====================================
       AFFICHAGE DES MOTEURS
       ===================================== */

    const motorCards = motorDetails.map(
        detail => {

            const motorCompartments = (
                compartments || []
            ).filter(

                item =>

                    Number(item.motor_id) ===
                    Number(detail.motor.id)

            );

            const extraContent =

                createGroup(

                    `Compartiments (${motorCompartments.length})`,

                    renderComponentList(
                        motorCompartments,
                        "MOTOR_COMPARTMENT",
                        photos,
                        tools
                    )

                )

                +

                createGroup(

                    `Codeurs (${detail.encoders.length})`,

                    renderComponentList(
                        detail.encoders,
                        "ENCODER",
                        photos,
                        tools
                    )

                )

                +

                createGroup(

                    `Capteurs moteur (${detail.sensors.length})`,

                    renderComponentList(
                        detail.sensors,
                        "MOTOR_SENSOR",
                        photos,
                        tools
                    )

                )

                +

                createGroup(

                    `Limit switch moteur (${detail.limits.length})`,

                    renderComponentList(
                        detail.limits,
                        "MOTOR_LIMIT_SWITCH",
                        photos,
                        tools
                    )

                );

            return renderComponent(

                detail.motor,

                "MOTOR",

                photos,

                tools,

                extraContent

            );

        }
    ).join("");

    /* =====================================
       AFFICHAGE TRANSVERSAL
       ===================================== */

    function renderWithMotor(
        items,
        type
    ) {

        if (!items.length) {

            return emptyMessage();

        }

        return items.map(item => {

            return renderComponent(

                item,

                type,

                photos,

                tools,

                `
                    <p class="muted">
                        Moteur :
                        ${escapeHTML(item.motorName)}
                    </p>
                `

            );

        }).join("");

    }

    const unavailable = `
        <p class="muted">
            API de cette rubrique non encore disponible.
        </p>
    `;

    /* =====================================
       ÉCRAN COMPLET
       ===================================== */

    contentArea.innerHTML = `

        <h1>
            Fonction :
            ${escapeHTML(selectedFunction.name)}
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

            `Codeurs (${allEncoders.length})`,

            renderWithMotor(
                allEncoders,
                "ENCODER"
            )

        )}

        ${createGroup(

            "Capteurs de fonction",

            functionSensors === null

                ? unavailable

                : renderComponentList(
                    functionSensors,
                    "FUNCTION_SENSOR",
                    photos,
                    tools
                )

        )}

        ${createGroup(

            `Capteurs moteur (${allSensors.length})`,

            renderWithMotor(
                allSensors,
                "MOTOR_SENSOR"
            )

        )}

        ${createGroup(

            "Limit switch de fonction",

            functionLimits === null

                ? unavailable

                : renderComponentList(
                    functionLimits,
                    "FUNCTION_LIMIT_SWITCH",
                    photos,
                    tools
                )

        )}

        ${createGroup(

            `Limit switch moteur (${allLimits.length})`,

            renderWithMotor(
                allLimits,
                "MOTOR_LIMIT_SWITCH"
            )

        )}

        ${createGroup(

            "Documents associés",

            `
                <p class="muted">
                    API documentaire à développer.
                </p>
            `

        )}

        ${
            photos === null || tools === null

                ? `
                    <p class="muted">
                        Les photos ou les outillages
                        ne sont pas encore accessibles
                        via le Worker.
                    </p>
                `

                : ""
        }

    `;

}

/* =====================================================
   RECHERCHE
   ===================================================== */

async function searchMEKA(query) {

    const [
        engines,
        functions
    ] = await Promise.all([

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

                value => String(value || "")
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

                value => String(value || "")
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

    const functionResults = foundFunctions.map(
        item => {

            const engine = engines.find(
                e =>

                    Number(e.id) ===
                    Number(item.engine_type_id)

                    ||

                    e.name === item.engine_name
            );

            if (!engine) {

                return "";

            }

            return createLink(

                `#/function/${item.id}/engine/${engine.id}`,

                item.name,

                `Fonction de ${engine.name}`

            );

        }
    ).join("");

    const results =
        engineResults + functionResults;

    contentArea.innerHTML = createPanel(

        `Recherche : ${query}`,

        `
            <div class="grid">

                ${
                    results ||
                    emptyMessage("Aucun résultat")
                }

            </div>

            <p class="muted">
                La recherche porte actuellement
                sur les engins et les fonctions.
            </p>
        `

    );

}

/* =====================================================
   ROUTEUR
   ===================================================== */

async function renderRoute() {

    showLoading();

    let path = "";

    try {

        path = decodeURIComponent(
            window.location.hash.slice(2) || ""
        );

    } catch {

        path = "";

    }

    const parts = path.split("/");

    try {

        /* ACCUEIL */

        if (!parts[0]) {

            showHome();

            return;

        }

        /* RTG / STS */

        if (
            parts[0] === "category" &&
            ["RTG", "STS"].includes(parts[1])
        ) {

            await loadCategory(parts[1]);

            return;

        }

        /* TYPE D'ENGIN */

        if (
            parts[0] === "engine" &&
            positiveId(parts[1])
        ) {

            await loadEngine(
                positiveId(parts[1])
            );

            return;

        }

        /* FONCTION */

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

        /* RECHERCHE */

        if (
            parts[0] === "search" &&
            parts[1]
        ) {

            await searchMEKA(
                parts.slice(1).join("/")
            );

            return;

        }

        /* MODULES */

        const modules = {

            documents: [

                "Documents",

                "Les documents seront filtrés par type d'engin."

            ],

            formations: [

                "Formations",

                "Le module Formations sera connecté prochainement."

            ],

            apropos: [

                "À propos",

                "MEKA : plateforme de connaissances techniques RTG et STS."

            ]

        };

        if (modules[parts[0]]) {

            const [
                title,
                description
            ] = modules[parts[0]];

            updateBreadcrumb([

                ["Accueil", "#/"],

                [title]

            ]);

            contentArea.innerHTML = createPanel(

                title,

                `<p>${escapeHTML(description)}</p>`

            );

            return;

        }

        throw new Error(
            "Écran introuvable"
        );

    } catch (error) {

        console.error(
            "MEKA :",
            error
        );

        contentArea.innerHTML = `

            <section class="panel">

                <h2>
                    Erreur
                </h2>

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

/* =====================================================
   BARRE DE RECHERCHE
   ===================================================== */

document.getElementById("searchForm")
    ?.addEventListener("submit", event => {

        event.preventDefault();

        const query = document
            .getElementById("searchInput")
            .value
            .trim();

        if (query) {

            window.location.hash =
                "#/search/" +
                encodeURIComponent(query);

        }

    });

/* =====================================================
   ADMINISTRATION
   ===================================================== */

document.getElementById("adminBtn")
    ?.addEventListener("click", () => {

        document
            .getElementById("adminModal")
            ?.showModal();

    });

/* =====================================================
   AGRANDISSEMENT PHOTOS
   ===================================================== */

document.addEventListener(
    "click",
    event => {

        const button = event.target.closest(
            "[data-photo]"
        );

        if (!button) {

            return;

        }

        const modal =
            document.getElementById("photoModal");

        const image =
            document.getElementById("largePhoto");

        const caption =
            document.getElementById("photoCaption");

        if (
            !modal ||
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

        modal.showModal();

    }
);

/* =====================================================
   CHANGEMENT D'ÉCRAN
   ===================================================== */

window.addEventListener(
    "hashchange",
    renderRoute
);

/* =====================================================
   DÉMARRAGE MEKA
   ===================================================== */

renderRoute();
