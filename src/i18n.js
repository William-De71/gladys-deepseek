// -----------------------------------------------------------------------------
// Texts of the integration, in English, French, German and Spanish (English
// fallback).
//
// The manifest carries its own labels; these are the texts the code writes at
// runtime: connection statuses, the result of the test button, the widget.
// German says "du", Spanish "usted", like Gladys. Model names are never
// translated.
// -----------------------------------------------------------------------------

const LANGUAGES = ['en', 'fr', 'de', 'es'];

const TEXTS = {
  // connection status and test action
  statusNoKey: {
    en: 'No DeepSeek API key: create one on platform.deepseek.com/api_keys and paste it in the configuration.',
    fr: 'Pas de clé d’API DeepSeek : créez-en une sur platform.deepseek.com/api_keys et collez-la dans la configuration.',
    de: 'Kein DeepSeek-API-Schlüssel: Erstelle einen auf platform.deepseek.com/api_keys und füge ihn in die Konfiguration ein.',
    es: 'No hay clave de API de DeepSeek: cree una en platform.deepseek.com/api_keys y péguela en la configuración.',
  },
  statusBadKey: {
    en: 'DeepSeek refused the API key: check it, or create a new one on platform.deepseek.com/api_keys.',
    fr: 'DeepSeek a refusé la clé d’API : vérifiez-la, ou créez-en une nouvelle sur platform.deepseek.com/api_keys.',
    de: 'DeepSeek hat den API-Schlüssel abgelehnt: Prüfe ihn oder erstelle einen neuen auf platform.deepseek.com/api_keys.',
    es: 'DeepSeek ha rechazado la clave de API: compruébela o cree una nueva en platform.deepseek.com/api_keys.',
  },
  statusNoBalance: {
    en: 'The balance of the DeepSeek account is spent: top it up on platform.deepseek.com/top_up.',
    fr: 'Le solde du compte DeepSeek est épuisé : rechargez-le sur platform.deepseek.com/top_up.',
    de: 'Das Guthaben des DeepSeek-Kontos ist aufgebraucht: Lade es auf platform.deepseek.com/top_up auf.',
    es: 'El saldo de la cuenta de DeepSeek está agotado: recárguelo en platform.deepseek.com/top_up.',
  },
  statusNoModel: {
    en: 'DeepSeek does not know the model {model} (wrong id or retired model): choose another model.',
    fr: 'DeepSeek ne connaît pas le modèle {model} (identifiant faux ou modèle retiré) : choisissez un autre modèle.',
    de: 'DeepSeek kennt das Modell {model} nicht (falsche ID oder eingestelltes Modell): Wähle ein anderes Modell.',
    es: 'DeepSeek no conoce el modelo {model} (identificador erróneo o modelo retirado): elija otro modelo.',
  },
  statusUnlistedModel: {
    en: '{model} is not in the model list of DeepSeek: it may be an old name that DeepSeek still redirects, or a wrong id.',
    fr: '{model} n’est pas dans la liste des modèles de DeepSeek : c’est peut-être un ancien nom que DeepSeek redirige encore, ou un identifiant faux.',
    de: '{model} steht nicht in der Modellliste von DeepSeek: Vielleicht ein alter Name, den DeepSeek noch umleitet, oder eine falsche ID.',
    es: '{model} no está en la lista de modelos de DeepSeek: puede ser un nombre antiguo que DeepSeek aún redirige, o un identificador erróneo.',
  },
  statusNoCustom: {
    en: 'A model is set to “Other model” but the model id field is empty or invalid.',
    fr: 'Un modèle est réglé sur « Autre modèle » mais le champ de l’identifiant est vide ou invalide.',
    de: 'Ein Modell steht auf „Anderes Modell“, aber das Feld der Modell-ID ist leer oder ungültig.',
    es: 'Un modelo está en «Otro modelo» pero el campo del identificador está vacío o no es válido.',
  },
  statusRateLimited: {
    en: 'DeepSeek is busy or the concurrent requests of the account are at their limit: try again in a moment.',
    fr: 'DeepSeek est chargé ou les requêtes simultanées du compte sont à leur limite : réessayez dans un moment.',
    de: 'DeepSeek ist ausgelastet oder die gleichzeitigen Anfragen des Kontos sind am Limit: Versuche es gleich noch einmal.',
    es: 'DeepSeek está saturado o las solicitudes simultáneas de la cuenta están en su límite: inténtelo de nuevo en un momento.',
  },
  statusUnreachable: {
    en: 'Cannot reach api.deepseek.com: check the internet access of Gladys.',
    fr: 'Impossible de joindre api.deepseek.com : vérifiez l’accès Internet de Gladys.',
    de: 'api.deepseek.com ist nicht erreichbar: Prüfe den Internetzugang von Gladys.',
    es: 'No se puede acceder a api.deepseek.com: compruebe el acceso a Internet de Gladys.',
  },
  statusApiError: {
    en: 'DeepSeek error: {detail}',
    fr: 'Erreur de DeepSeek : {detail}',
    de: 'DeepSeek-Fehler: {detail}',
    es: 'Error de DeepSeek: {detail}',
  },
  statusInitFailed: {
    en: 'Initialization failed, check the integration logs.',
    fr: 'L’initialisation a échoué, consultez les journaux de l’intégration.',
    de: 'Die Initialisierung ist fehlgeschlagen, prüfe die Protokolle der Integration.',
    es: 'La inicialización ha fallado, consulte los registros de la integración.',
  },
  role_chat: { en: 'Chat', fr: 'Discussion', de: 'Chat', es: 'Chat' },
  role_router: { en: 'Router', fr: 'Routeur', de: 'Router', es: 'Enrutador' },
  testAnswered: {
    en: '{model} answered in {seconds} s.',
    fr: '{model} a répondu en {seconds} s.',
    de: '{model} hat in {seconds} s geantwortet.',
    es: '{model} ha respondido en {seconds} s.',
  },
  testBalance: {
    en: 'Balance of the account: {amount}.',
    fr: 'Solde du compte : {amount}.',
    de: 'Guthaben des Kontos: {amount}.',
    es: 'Saldo de la cuenta: {amount}.',
  },

  // widget
  widgetNoKey: {
    en: 'No DeepSeek API key yet: add it in the configuration of the integration, then choose DeepSeek in Settings, Artificial Intelligence.',
    fr: 'Pas encore de clé d’API DeepSeek : ajoutez-la dans la configuration de l’intégration, puis choisissez DeepSeek dans Paramètres, Intelligence artificielle.',
    de: 'Noch kein DeepSeek-API-Schlüssel: Füge ihn in der Konfiguration der Integration hinzu und wähle dann DeepSeek unter Einstellungen, Künstliche Intelligenz.',
    es: 'Todavía no hay clave de API de DeepSeek: añádala en la configuración de la integración y luego elija DeepSeek en Ajustes, Inteligencia artificial.',
  },
  tileBalance: { en: 'Balance', fr: 'Solde', de: 'Guthaben', es: 'Saldo' },
  tileCostToday: {
    en: 'Cost today',
    fr: 'Coût du jour',
    de: 'Kosten heute',
    es: 'Coste hoy',
  },
  tileCostMonth: {
    en: 'Month cost',
    fr: 'Coût du mois',
    de: 'Monatskosten',
    es: 'Coste del mes',
  },
  tileRequestsToday: {
    en: 'Requests today',
    fr: 'Appels du jour',
    de: 'Anfragen heute',
    es: 'Solicitudes hoy',
  },
  tileErrorsToday: {
    en: 'Errors today',
    fr: 'Erreurs du jour',
    de: 'Fehler heute',
    es: 'Errores hoy',
  },
  chartTokensTitle: {
    en: 'Thousands of tokens per day',
    fr: 'Milliers de jetons par jour',
    de: 'Tausend Tokens pro Tag',
    es: 'Miles de tokens por día',
  },
  chartTokensSeries: { en: 'Tokens', fr: 'Jetons', de: 'Tokens', es: 'Tokens' },
  rowState: { en: 'DeepSeek', fr: 'DeepSeek', de: 'DeepSeek', es: 'DeepSeek' },
  stateOk: { en: 'Answering', fr: 'Répond', de: 'Antwortet', es: 'Responde' },
  stateNoKey: {
    en: 'No API key',
    fr: 'Pas de clé d’API',
    de: 'Kein API-Schlüssel',
    es: 'Sin clave de API',
  },
  stateNoBalance: {
    en: 'Balance spent',
    fr: 'Solde épuisé',
    de: 'Guthaben leer',
    es: 'Saldo agotado',
  },
  stateFailing: {
    en: 'Failing since {time}',
    fr: 'En erreur depuis {time}',
    de: 'Fehler seit {time}',
    es: 'Con errores desde {time}',
  },
  rowModels: { en: 'Models', fr: 'Modèles', de: 'Modelle', es: 'Modelos' },
  rowPrice: { en: 'Price', fr: 'Tarif', de: 'Preis', es: 'Tarifa' },
  pricePeak: {
    en: 'Peak until {time}',
    fr: 'Heures pleines jusqu’à {time}',
    de: 'Hauptzeit bis {time}',
    es: 'Hora punta hasta {time}',
  },
  priceOffPeak: {
    en: 'Off-peak (½) until {time}',
    fr: 'Heures creuses (½) jusqu’à {time}',
    de: 'Nebenzeit (½) bis {time}',
    es: 'Hora valle (½) hasta {time}',
  },
  rowLastRequest: {
    en: 'Last request',
    fr: 'Dernière requête',
    de: 'Letzte Anfrage',
    es: 'Última solicitud',
  },
  valueLastRequest: {
    en: '{use}, {ago}',
    fr: '{use}, {ago}',
    de: '{use}, {ago}',
    es: '{use}, {ago}',
  },
  valueLastRequestTime: {
    en: '{use}, {ago} ({seconds} s)',
    fr: '{use}, {ago} ({seconds} s)',
    de: '{use}, {ago} ({seconds} s)',
    es: '{use}, {ago} ({seconds} s)',
  },
  rowLastError: {
    en: 'Last error',
    fr: 'Dernière erreur',
    de: 'Letzter Fehler',
    es: 'Último error',
  },
  buttonUsage: {
    en: 'DeepSeek usage',
    fr: 'Conso DeepSeek',
    de: 'DeepSeek-Nutzung',
    es: 'Uso DeepSeek',
  },
  use_chat: { en: 'chat', fr: 'discussion', de: 'Chat', es: 'chat' },
  use_router: { en: 'router', fr: 'routeur', de: 'Router', es: 'enrutador' },
  use_digest: {
    en: 'weekly digest',
    fr: 'résumé hebdo',
    de: 'Wochenrückblick',
    es: 'resumen semanal',
  },
  use_web: { en: 'web search', fr: 'recherche web', de: 'Websuche', es: 'búsqueda web' },
  kind_auth: {
    en: 'key refused',
    fr: 'clé refusée',
    de: 'Schlüssel abgelehnt',
    es: 'clave rechazada',
  },
  kind_balance: {
    en: 'balance spent',
    fr: 'solde épuisé',
    de: 'Guthaben leer',
    es: 'saldo agotado',
  },
  kind_model: {
    en: 'model unavailable',
    fr: 'modèle indisponible',
    de: 'Modell nicht verfügbar',
    es: 'modelo no disponible',
  },
  kind_rate_limit: {
    en: 'busy',
    fr: 'saturé',
    de: 'ausgelastet',
    es: 'saturado',
  },
  kind_request: {
    en: 'request refused',
    fr: 'requête refusée',
    de: 'Anfrage abgelehnt',
    es: 'solicitud rechazada',
  },
  kind_server: {
    en: 'DeepSeek error',
    fr: 'erreur de DeepSeek',
    de: 'DeepSeek-Fehler',
    es: 'error de DeepSeek',
  },
  kind_unreachable: {
    en: 'unreachable',
    fr: 'injoignable',
    de: 'nicht erreichbar',
    es: 'inaccesible',
  },
  kind_timeout: { en: 'too slow', fr: 'trop lent', de: 'zu langsam', es: 'demasiado lento' },

  // durations
  never: { en: 'Never', fr: 'Jamais', de: 'Nie', es: 'Nunca' },
  justNow: { en: 'just now', fr: 'à l’instant', de: 'gerade eben', es: 'ahora mismo' },
  minutesAgo: {
    en: '{n} min ago',
    fr: 'il y a {n} min',
    de: 'vor {n} Min.',
    es: 'hace {n} min',
  },
  hoursAgo: { en: '{n} h ago', fr: 'il y a {n} h', de: 'vor {n} Std.', es: 'hace {n} h' },
  daysAgo: {
    en: '{n} days ago',
    fr: 'il y a {n} jours',
    de: 'vor {n} Tagen',
    es: 'hace {n} días',
  },
};

/**
 * @description Whether a value is a language of the integration.
 * @param {unknown} value - The value.
 * @returns {boolean} True for en, fr, de, es.
 */
function isLanguage(value) {
  return LANGUAGES.includes(value);
}

/**
 * @description A text in a language, with its values.
 * @param {string} key - A TEXTS key.
 * @param {string} language - The language (English when unknown).
 * @param {object} [values] - The values of the `{placeholders}`.
 * @returns {string} The text, the key itself when unknown.
 */
function t(key, language, values = {}) {
  const entry = TEXTS[key];
  if (!entry) {
    return key;
  }
  const template = entry[isLanguage(language) ? language : 'en'] ?? entry.en;
  return template.replace(/\{(\w+)\}/g, (whole, name) =>
    values[name] === undefined || values[name] === null ? '' : String(values[name]),
  );
}

/**
 * @description A text in the four languages.
 * @param {string|Function} key - A TEXTS key, or `(language) => text`.
 * @param {object|Function} [values] - The values, or `(language) => values`.
 * @returns {object} `{ en, fr, de, es }`.
 */
function all(key, values = {}) {
  return Object.fromEntries(
    LANGUAGES.map((language) => [
      language,
      typeof key === 'function'
        ? key(language)
        : t(key, language, typeof values === 'function' ? values(language) : values),
    ]),
  );
}

/**
 * @description How long ago an instant was: "just now", "12 min ago", "3 h ago".
 * @param {number} at - The instant, in ms (0: never).
 * @param {number} now - Now, in ms.
 * @param {string} language - The language.
 * @returns {string} The text.
 */
function ago(at, now, language) {
  if (!at) {
    return t('never', language);
  }
  const minutes = Math.floor((now - at) / 60000);
  if (minutes < 1) {
    return t('justNow', language);
  }
  if (minutes < 60) {
    return t('minutesAgo', language, { n: minutes });
  }
  const hours = Math.floor(minutes / 60);
  if (hours < 48) {
    return t('hoursAgo', language, { n: hours });
  }
  return t('daysAgo', language, { n: Math.floor(hours / 24) });
}

/**
 * @description A number in the format of a language.
 * @param {number} value - The number.
 * @param {string} language - The language.
 * @param {number} [decimals] - The decimals at most.
 * @returns {string} "12,5" in French.
 */
function formatNumber(value, language, decimals = 1) {
  if (!Number.isFinite(value)) {
    return '–';
  }
  return new Intl.NumberFormat(isLanguage(language) ? language : 'en', {
    maximumFractionDigits: decimals,
  }).format(value);
}

/**
 * @description An amount of money in the format of a language: "$1.23",
 * "1,23 $US"; below 1, up to four decimals so that a cost of a few tenths of
 * a cent still shows ("$0.0042").
 * @param {number} value - The amount.
 * @param {string} currency - "USD" or "CNY".
 * @param {string} language - The language.
 * @returns {string} The text, '–' when not a number.
 */
function formatMoney(value, currency, language) {
  if (!Number.isFinite(value)) {
    return '–';
  }
  const small = Math.abs(value) > 0 && Math.abs(value) < 1;
  try {
    return new Intl.NumberFormat(isLanguage(language) ? language : 'en', {
      style: 'currency',
      currency: /^[A-Z]{3}$/.test(currency) ? currency : 'USD',
      currencyDisplay: 'narrowSymbol',
      minimumFractionDigits: 2,
      maximumFractionDigits: small ? 4 : 2,
    }).format(value);
  } catch {
    return `${formatNumber(value, language, 2)} ${currency}`;
  }
}

export { LANGUAGES, TEXTS, isLanguage, t, all, ago, formatNumber, formatMoney };
