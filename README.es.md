# Gladys DeepSeek

[English](README.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · **Español**

[![Licencia: Apache-2.0](https://img.shields.io/badge/licencia-Apache--2.0-blue.svg)](LICENSE)
[![Última versión](https://img.shields.io/github/v/release/William-De71/gladys-deepseek?sort=semver)](https://github.com/William-De71/gladys-deepseek/releases)
[![CI](https://img.shields.io/github/actions/workflow/status/William-De71/gladys-deepseek/release.yml?branch=main&label=CI)](https://github.com/William-De71/gladys-deepseek/actions/workflows/release.yml)
[![Gladys](https://img.shields.io/badge/Gladys-%E2%89%A5%205.3.0-2f6fb5)](https://gladysassistant.com)

![DeepSeek para Gladys Assistant](cover.jpg)

Integración externa de [Gladys Assistant](https://gladysassistant.com) que hace funcionar el asistente de Gladys con **DeepSeek**: sus propios modelos V4 (V4.1 Flash, V4 Pro) mediante la API oficial, a un precio muy bajo, con un modo de razonamiento para mejores escenas. Una vez elegida en Ajustes → Inteligencia artificial, el modelo elegido responde al chat, controla sus dispositivos, crea escenas, responde a la acción de escena «preguntar a la IA» y redacta el resumen semanal — con su propia clave de DeepSeek, con o sin cuenta Gladys Plus.

Documentación de usuario: [English](docs/en.md) · [Français](docs/fr.md) · [Deutsch](docs/de.md) · [Español](docs/es.md).

Sin relación con DeepSeek. **Aún no probada con una clave real de DeepSeek**: las solicitudes siguen la referencia oficial de la API de DeepSeek, y las pruebas se ejecutan contra una API simulada (solo se ha observado el rechazo de una clave errónea). Sus comentarios son bienvenidos.

## Funciones

- **Proveedor de IA** (`type: "ai"`, Gladys 5.3+): cada solicitud de IA de Gladys va a DeepSeek — el chat con sus llamadas a herramientas, el enrutador de intenciones, la acción de escena «preguntar a la IA», el resumen semanal.
- **Dos modelos**: un modelo del chat y un modelo del enrutador, entre DeepSeek V4.1 Flash (por defecto, lee las imágenes del chat), DeepSeek V4 Pro o cualquier otro identificador de modelo de DeepSeek.
- **Modo de razonamiento** del modelo del chat (desactivado, bajo, alto, máximo); el razonamiento de las respuestas anteriores se guarda en memoria y se devuelve como DeepSeek exige con herramientas; el enrutador nunca razona.
- **Saldo y coste**: el saldo de la cuenta prepago leído en DeepSeek, el coste de cada respuesta estimado según los precios publicados, caché de contexto y mitad de precio en hora valle incluidos.
- **Acción de escena «preguntar con búsqueda web»**: DeepSeek busca en la web con su propio buscador (gratuito) y responde brevemente; la opción **búsqueda profunda** razona, busca varias veces y abre páginas. La respuesta y las fuentes son salidas.
- **Acción de escena «leer el saldo»**, gratuita.
- **Disparadores de escena**: el asistente falla (clave rechazada, saldo agotado, servicio saturado, modelo no disponible, API inaccesible) y vuelve a responder, una vez por fallo; **el saldo se agota** por debajo de un importe que usted elige.
- **Widget del panel**: saldo, coste estimado del día y del mes, solicitudes y errores del día, tokens por día durante 30 días, tarifa actual (hora punta o valle), última respuesta y último error.
- Botón **Probar la conexión**; la pantalla de configuración indica si DeepSeek acepta la clave y si el saldo aún puede pagar, sin gastar nada.
- Inglés, francés, alemán y español.

## Funcionamiento

![Arquitectura: Gladys habla con el contenedor de la integración, que habla con la API de DeepSeek por HTTPS (ilustración)](docs/assets/architecture.svg)

```mermaid
flowchart LR
  G[(Gladys)] -- "solicitud de IA (formato OpenAI) por WebSocket" --> I[contenedor gladys-deepseek]
  I -- "respuesta, eventos de escena, widget" --> G
  I -- "HTTPS /chat/completions" --> D[DeepSeek api.deepseek.com]
  I -- "HTTPS /models, /user/balance (gratuitos)" --> D
  D -- "ejecuta el modelo" --> M[V4.1 Flash, V4 Pro]
```

Todo el bucle agéntico (prompts, herramientas, historial, reducción de imágenes) se queda en Gladys; la integración elige el modelo y prepara cada solicitud y su respuesta:

```mermaid
sequenceDiagram
  participant U as Usuario
  participant G as Gladys
  participant I as Integración
  participant D as DeepSeek
  U->>G: «Enciende el salón»
  G->>I: solicitud del enrutador (purpose intent-classification)
  I->>D: deepseek-flash, razonamiento desactivado
  D-->>I: «devices»
  I-->>G: respuesta
  G->>I: solicitud del chat con las herramientas de dispositivos, tool_choice required
  I->>D: deepseek-flash, razonamiento activado, reasoning_effort low
  D-->>I: reasoning_content + llamada a herramienta device_set_value
  I->>I: guarda el razonamiento, por id de llamada
  I-->>G: respuesta con tool_calls (sin razonamiento)
  G->>G: ejecuta la herramienta, añade el resultado
  G->>I: solicitud del chat con el resultado de la herramienta
  I->>D: mismo historial + el razonamiento devuelto (caché de contexto)
  D-->>I: «El salón está encendido.» + usage
  I-->>G: respuesta
  G->>U: «El salón está encendido.»
```

Lo que gestiona la integración: llamadas a herramientas y resultados siempre emparejados (los ids que Gladys escribe para una llamada sin id, como `unknown`, reciben uno estable; una llamada sola recibe un resultado de sustitución); el razonamiento de cada respuesta anterior devuelto al historial, como exige el modo de razonamiento con herramientas — cuando uno no se conoce (tras un reinicio de la integración), la solicitud sale sin razonamiento en lugar de ser rechazada; un nuevo intento sin razonamiento o sin `tool_choice` si DeepSeek los rechaza; las generaciones que fallan después del HTTP 200; los límites que Gladys impone a una respuesta. Un 429, un 5xx o un fallo de red se reintenta mientras el tiempo de espera del núcleo lo permita (18 s para el enrutador, 110 s para el chat).

### Transporte

`transports: ["cloud"]`: todo va a `api.deepseek.com` por HTTPS. **DeepSeek ve cada mensaje del chat, el historial, las definiciones y resultados de las herramientas (el estado de los dispositivos que consulta el asistente) y las imágenes del chat**, y las respuestas controlan sus dispositivos y escenas. DeepSeek tiene su sede en Hangzhou, China; su [política de privacidad](https://cdn.deepseek.com/policies/en-US/deepseek-privacy-policy.html) indica que los datos se almacenan en la República Popular China y pueden servir para mejorar sus modelos. Gladys nunca recurre a Gladys Plus cuando DeepSeek falla: el chat dice qué ocurre. `/data` solo guarda los contadores del widget; el razonamiento se queda en memoria.

## Modelos

| Opción              | Identificador     | Uso                                                        | Precio (entrada / salida, punta) |
| ------------------- | ----------------- | ---------------------------------------------------------- | -------------------------------- |
| DeepSeek V4.1 Flash | `deepseek-flash`  | Chat y enrutador (por defecto), lee imágenes, búsqueda web | 0,30 $ / 1,20 $ por M de tokens  |
| DeepSeek V4 Pro     | `deepseek-v4-pro` | El modelo grande, para escenas complejas; sin imágenes     | 1,32 $ / 3,96 $ por M de tokens  |
| Otro modelo         | su identificador  | Cualquier modelo de la documentación (coste no estimado)   | —                                |

Comprobado el 3 de diciembre de 2026 ([Models & Pricing](https://api-docs.deepseek.com/quick_start/pricing)). La entrada que ya está en la caché de contexto cuesta cincuenta veces menos; fuera de 01:00–04:00 y 06:00–10:00 UTC entre semana todo cuesta la mitad. `deepseek-flash` sigue la última versión de Flash (hoy V4.1-Flash-1017). Ambos modelos: 1M de tokens de contexto, esfuerzos de razonamiento low, high y max.

## Escenas y widget

![El widget de consumo: saldo, coste del día y del mes, solicitudes y errores del día, tokens por día, modelos, tarifa actual, última solicitud y último error (ilustración generada, no una captura de pantalla)](docs/assets/widgets.es.png)

- **Acción «DeepSeek: preguntar con búsqueda web»**: campos `question` (se admiten variables de escena), `instructions` (opcional), `deep` (búsqueda profunda, desactivada por defecto); salidas `answer` y `sources` (una por línea, primero las páginas citadas). Siempre `deepseek-flash` con la herramienta `deepseek_web_search`, razonamiento desactivado (búsqueda web) o activado (búsqueda profunda); se da al modelo la fecha del día. La búsqueda es gratuita; las páginas leídas cuentan como tokens de entrada.
- **Acción «DeepSeek: leer el saldo»**: salidas `balance` (número), `currency` (`USD` o `CNY`), `available` (booleano).
- **Disparador «DeepSeek: el asistente falla»**: variables `kind` (`auth`, `balance`, `rate_limit`, `model`, `unreachable`, `timeout`, `server`), `message`, `use`, `model`; filtro por tipo. Una solicitud rechazada (HTTP 400 o 422, revisión de contenido, un modelo que no lee una imagen) solo afecta a esa solicitud y no dispara nada.
- **Disparador «DeepSeek: el asistente vuelve a responder»**: variable `down_minutes`.
- **Disparador «DeepSeek: el saldo se agota»**: variables `balance`, `currency`, `threshold`. Una vez por debajo del importe de alerta de la configuración, de nuevo solo después de una recarga (y una vez más tras un reinicio si sigue por debajo).
- **Widget «Consumo DeepSeek»**: el saldo se lee en DeepSeek (cada 30 minutos y después de las solicitudes); los costes los estima la integración a partir del `usage` de cada respuesta, así que las solicitudes hechas fuera de Gladys con la misma cuenta no están incluidas, y los festivos chinos (hora valle) cuentan a precio completo. El saldo sigue siendo la referencia.

Ejemplos:

- _Cada mañana a las 7:30_ → **preguntar con búsqueda web** «las tres noticias principales del día en España, en tres frases cortas» → enviar `{{answer}}` por Telegram.
- _Cuando el saldo se agota_ → enviar un mensaje al administrador: «Saldo de DeepSeek: {{triggerEvent.data.balance}} {{triggerEvent.data.currency}}».
- _Cada lunes a las 9:00_ → **leer el saldo** → enviarlo por correo.

## Requisitos

- Gladys Assistant **5.3.0** o posterior (proveedores de IA); las instancias más antiguas no pueden instalar la integración.
- Una cuenta en la plataforma de DeepSeek, una clave de API de [platform.deepseek.com/api_keys](https://platform.deepseek.com/api_keys) y un saldo recargado ([recargar](https://platform.deepseek.com/top_up)). DeepSeek es prepago: el asistente se detiene (HTTP 402) cuando el saldo se agota. Un hogar gasta desde menos de un céntimo hasta unos céntimos al día.

## Instalación

- **Desde la tienda**: Integraciones → DeepSeek → Instalar.
- **Desde la URL del repositorio**: Integraciones → integración externa → `https://github.com/William-De71/gladys-deepseek`.
- **Modo desarrollador**: ejecute `npm start` con las variables que da Gladys (ver Desarrollo).

## Configuración

| Campo o botón            | Por defecto         | Función                                                                  |
| ------------------------ | ------------------- | ------------------------------------------------------------------------ |
| Clave de API de DeepSeek | —                   | Obligatoria, secreta: nunca se vuelve a mostrar ni se registra           |
| Modelo del chat          | DeepSeek V4.1 Flash | Chat, creación de escenas, resumen semanal                               |
| Modelo del enrutador     | DeepSeek V4.1 Flash | Clasifica cada mensaje antes de la respuesta, sin razonar, en < 20 s     |
| Identificador del otro   | —                   | Se usa cuando un modelo está en «Otro modelo»                            |
| Razonamiento             | bajo                | Del modelo del chat: desactivado, bajo, alto, máximo                     |
| Longitud máxima          | 8192 tokens         | Razonamiento incluido                                                    |
| Alerta de saldo bajo     | 1                   | El disparador «el saldo se agota», en la moneda de la cuenta; 0: apagado |
| Probar la conexión       | —                   | Una respuesta corta de cada modelo con su tiempo, y luego el saldo       |

## Uso

1. En Gladys (Integraciones → DeepSeek → Configuración): pegue la clave de API, elija los modelos y pulse **Probar la conexión**.
2. Ajustes → **Inteligencia artificial**: elija **DeepSeek** como proveedor.
3. Hable con Gladys en el chat; añada el widget a un panel; use los disparadores y las acciones de escena en sus escenas.

## Desarrollo

```bash
npm install
npm test                       # node --test, una API de DeepSeek simulada en 127.0.0.1, nunca la red
npm run lint                   # ESLint
npm run format:check           # Prettier
npx github:GladysAssistant/integration-store . --skip-image-check
scripts/build-cover.sh         # cover.jpg a partir de docs/assets/cover.svg
docs/illustrations/render.sh   # docs/assets/widgets.<lang>.png
```

En local, el SDK lee `GLADYS_HOST_API_URL`, `GLADYS_INTEGRATION_TOKEN` y `GLADYS_INTEGRATION_SELECTOR` (los da Gladys en modo desarrollador), y la integración lee `TZ`. `DEBUG=gladys-integration-sdk` muestra los registros del SDK.

Las pruebas cubren el cliente HTTP (errores, saldo, líneas de espera, generaciones fallidas, reintentos, plazos), la lista de modelos, los precios (hora punta, caché), la memoria del razonamiento, la conversión en ambos sentidos (`validateAiCompletion` del SDK, emparejamiento), el gestor del chat (modelos por uso, razonamiento, razonamiento devuelto, alternativas), la búsqueda web, el disparador de saldo, los contadores, el widget (`validateWidgetContent`), el manifiesto, los cuatro idiomas, el script de publicación y toda la integración contra el Gladys simulado del SDK. `test/structure.test.js` congela cada clave que guardan los usuarios.

## Proceso de publicación

![Cadena de publicación (ilustración)](docs/assets/release-pipeline.svg)

Cada fusión en `main` ejecuta la CI y luego calcula la versión a partir de los [Conventional Commits](https://www.conventionalcommits.org/) desde la última etiqueta: `feat` → menor, `fix` / `perf` → parche, `!` o `BREAKING CHANGE` → mayor (una menor antes de 1.0.0); `docs`, `chore`, `ci`, `test`, `style`, `refactor`, `build` solos no publican nada. Se genera la sección del changelog, se sube la etiqueta, se construye la imagen multiarquitectura, luego `main` recibe el commit de publicación, se crea la GitHub Release y un último trabajo comprueba la imagen pública, el validador de la tienda y el topic.

- El título de la pull request se convierte en el commit squash y luego en la línea del changelog: escríbalo en inglés, para el usuario (`pr-title.yml` lo comprueba). Nunca edite `CHANGELOG.md` a mano.
- La 1.0.0 es una decisión: Actions → Release → Run workflow con `release-as: 1.0.0`. `dry-run` muestra la versión y las notas sin publicar.
- **Rama protegida**: los rulesets exigen una pull request en `main` y bloquean las etiquetas `v*`; solo pasan el mantenedor y las deploy keys. La publicación sube con la deploy key del entorno `release` (secreto `RELEASE_DEPLOY_KEY`, solo `main`): una ejecución desde otra rama nunca la obtiene. `build.yml` y `github-release.yml` no arrancan con una etiqueta: la publicación los llama, o láncelos a mano (Actions → Run workflow, con `version` para la imagen) para terminar una publicación.
- Tras la primera publicación, haga público el paquete de `ghcr.io` (Package settings → Change visibility), o Gladys no podrá descargarlo.

## Solución de problemas

Vea [docs/es.md](docs/es.md#solución-de-problemas). Informe de los problemas con las versiones de Gladys y de la integración, los modelos elegidos, el nivel de razonamiento y el mensaje de **Probar la conexión**. Nunca pegue su clave de API.

## Contribuir

Las issues y pull requests son bienvenidas, sobre todo de personas con una clave de DeepSeek: una solicitud que falla (sin la clave) ayuda mucho. Ejecute `npm run format:check && npm run lint && npm test` antes de abrir una pull request, y no cambie ninguna clave guardada (vea [CLAUDE.md](CLAUDE.md)).

## Seguridad

Vea [SECURITY.md](SECURITY.md): informe de las vulnerabilidades en privado. La clave de API es un campo `secret`: nunca se registra, nunca se escribe en `/data` y solo se envía a `api.deepseek.com` por HTTPS.

## Capturas pendientes

Las imágenes de arriba son ilustraciones, no capturas. Las capturas reales irán en `docs/assets/screenshots/` (PNG, 1280 × 800): `configuration.png` (la configuración con su estado), `ai-settings.png` (DeepSeek elegido en Ajustes → Inteligencia artificial), `chat.png` (un chat que enciende un dispositivo), `scene-web-search.png` (la acción de búsqueda web en una escena).

## Licencia

[Licencia Apache 2.0](LICENSE) — vea también [NOTICE](NOTICE). DeepSeek es una marca de Hangzhou DeepSeek Artificial Intelligence Co., Ltd. Este proyecto no está afiliado a DeepSeek, ni respaldado ni patrocinado por DeepSeek. Gracias a la documentación y al SDK de Gladys, y a la documentación de DeepSeek.
