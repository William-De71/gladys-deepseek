# DeepSeek

## Presentación

Esta integración hace funcionar el asistente de Gladys con **DeepSeek**, que sirve sus propios modelos V4 mediante una API oficial a un precio muy bajo. Una vez elegida en **Ajustes → Inteligencia artificial**, cada solicitud de IA de Gladys va a DeepSeek: el chat y los dispositivos que controla, las escenas que crea, la acción de escena «preguntar a la IA» y el resumen semanal. Funciona con su propia clave de DeepSeek, con o sin cuenta Gladys Plus.

También añade una acción de escena que hace una pregunta **con búsqueda web**, una acción de escena que lee el **saldo** de la cuenta, tres disparadores de escena (el asistente falla, vuelve a responder, el saldo se agota) y un widget del panel con el saldo, el **coste estimado** del día y del mes, las solicitudes y los tokens.

Sin relación con DeepSeek. Aún no probada con una clave real de DeepSeek: sus comentarios son bienvenidos.

## Requisitos previos

- Gladys Assistant 5.3.0 o posterior.
- Una cuenta en la plataforma de DeepSeek y una clave de API: [platform.deepseek.com/api_keys](https://platform.deepseek.com/api_keys) → **Create new API key**.
- **Un saldo recargado**: DeepSeek es prepago ([platform.deepseek.com/top_up](https://platform.deepseek.com/top_up)). Cada respuesta se descuenta del saldo; cuando se agota, el asistente se detiene (error 402) hasta la próxima recarga.
- **Precios** (por millón de tokens, hora punta): V4.1 Flash 0,30 $ de entrada, 0,006 $ para la entrada que ya está en la caché de contexto, 1,20 $ de salida; V4 Pro de tres a cuatro veces más. **Fuera de 01:00–04:00 y 06:00–10:00 UTC entre semana, todo cuesta la mitad** (fines de semana y festivos chinos incluidos). El razonamiento cuenta como salida. Un hogar gasta desde menos de un céntimo hasta unos céntimos al día.
- Lo que sale de su casa: cada mensaje del chat, el historial, las herramientas que ofrece Gladys y sus resultados (el estado de los dispositivos que consulta el asistente) y las imágenes del chat van a DeepSeek por HTTPS. DeepSeek es una empresa con sede en Hangzhou, China: su [política de privacidad](https://cdn.deepseek.com/policies/en-US/deepseek-privacy-policy.html) indica que los datos se almacenan en la República Popular China y pueden servir para mejorar sus modelos. Las respuestas controlan sus dispositivos y crean escenas.

## Configuración

| Campo o botón                             | Por defecto         | Función                                                                                 |
| ----------------------------------------- | ------------------- | --------------------------------------------------------------------------------------- |
| Clave de API de DeepSeek                  | —                   | Obligatoria (empieza por `sk-`). Nunca se vuelve a mostrar ni se registra               |
| Modelo del chat                           | DeepSeek V4.1 Flash | Responde al chat, crea escenas, redacta el resumen semanal                              |
| Modelo del enrutador                      | DeepSeek V4.1 Flash | Clasifica cada mensaje antes de la respuesta, siempre sin razonar, en menos de 20 s     |
| Identificador del otro modelo             | —                   | Solo para «Otro modelo»: el identificador exacto de la documentación de DeepSeek        |
| Razonamiento del modelo del chat          | Bajo                | Desactivado, bajo, alto o máximo: mejores escenas, respuestas más lentas y caras        |
| Longitud máxima de una respuesta (tokens) | 8192                | Razonamiento incluido                                                                   |
| Alerta de saldo bajo                      | 1                   | El disparador «el saldo se agota» salta por debajo de este importe (moneda), 0: apagado |
| Probar la conexión                        | —                   | Una respuesta corta de cada modelo con su tiempo, y luego el saldo de la cuenta         |

El estado de la pantalla de configuración indica si DeepSeek acepta la clave y si el saldo aún puede pagar, sin gastar nada.

## Uso

1. Integraciones → **DeepSeek** → Configuración: pegue la clave de API, mantenga los modelos por defecto y pulse **Probar la conexión**.
2. Ajustes → **Inteligencia artificial**: elija **DeepSeek**.
3. Hable con Gladys en el chat: «enciende el salón», «¿qué temperatura hace en el dormitorio?», «crea una escena que cierre las persianas al atardecer».

### Elegir los modelos

- **DeepSeek V4.1 Flash** (por defecto): rápido y económico, fiable con herramientas, lee las imágenes del chat. `deepseek-flash` apunta siempre a la última versión de Flash.
- **DeepSeek V4 Pro**: el modelo grande, para escenas complejas; de tres a cuatro veces más caro, no lee imágenes.
- **Otro modelo**: cualquier identificador de la [documentación de DeepSeek](https://api-docs.deepseek.com/quick_start/pricing), por ejemplo un sucesor. Su coste no se estima.

El **modo de razonamiento** da mejores escenas. Con herramientas, DeepSeek necesita el razonamiento de cada respuesta anterior de la conversación: la integración lo guarda en memoria. Tras un reinicio de la integración, una conversación en curso sigue sin razonamiento (una nueva vuelve a razonar). El enrutador nunca razona.

### Widget del panel

El widget **Consumo DeepSeek** muestra el saldo de la cuenta (leído en DeepSeek cada 30 minutos y después de las solicitudes), el coste estimado del día y del mes, las solicitudes y los errores del día, los tokens por día durante 30 días, si DeepSeek responde, los modelos, la tarifa actual (hora punta o valle, hasta cuándo), la última solicitud y el último error. Los costes los estima la integración según los precios publicados: el saldo sigue siendo la referencia (los festivos chinos, en hora valle, se cuentan a precio completo).

![El widget de consumo: saldo, coste del día y del mes, solicitudes y errores del día, tokens por día, modelos, tarifa actual, última solicitud y último error (ilustración generada, no una captura de pantalla)](https://raw.githubusercontent.com/William-De71/gladys-deepseek/main/docs/assets/widgets.es.png)

### Escenas

- **Acción «DeepSeek: preguntar con búsqueda web»**: DeepSeek busca en la web con su propio buscador y responde en pocas frases. Campos: la pregunta (se admiten variables de escena), instrucciones adicionales, **búsqueda profunda** (el modelo razona, busca varias veces y abre páginas: más lento, más tokens). Salidas: la respuesta y las fuentes, una por línea. La búsqueda es gratuita; las páginas leídas cuentan como tokens de entrada. Siempre V4.1 Flash, el único modelo con las herramientas web.
- **Acción «DeepSeek: leer el saldo»**: devuelve el saldo, su moneda y si basta para responder. Gratuito.
- **Disparador «DeepSeek: el asistente falla»**: una vez por fallo (clave rechazada, saldo agotado, servicio saturado, modelo no disponible, API inaccesible, demasiado lento, error de DeepSeek), con el tipo, el mensaje, la solicitud y el modelo.
- **Disparador «DeepSeek: el asistente vuelve a responder»**: la primera respuesta tras un fallo, con los minutos de fallo.
- **Disparador «DeepSeek: el saldo se agota»**: cuando el saldo baja del importe de alerta, con el saldo, la moneda y el importe. Una vez, y de nuevo solo después de una recarga (y una vez más tras un reinicio si sigue por debajo).

Ejemplos: cada mañana, preguntar con búsqueda web por las noticias del día y enviar la respuesta por Telegram; cuando el saldo se agota, enviar un mensaje al administrador; cada lunes, leer el saldo y enviarlo por correo.

## Solución de problemas

- **«DeepSeek ha rechazado la clave de API»**: vuelva a copiar la clave desde platform.deepseek.com/api_keys; una clave eliminada da el mismo mensaje.
- **«El saldo de la cuenta de DeepSeek está agotado»**: recárguelo en platform.deepseek.com/top_up. El asistente vuelve a responder en el siguiente mensaje.
- **«DeepSeek está saturado»**: demasiadas solicitudes simultáneas o un servicio sobrecargado; la integración ya reintenta varias veces. Inténtelo de nuevo en un momento.
- **«DeepSeek no conoce el modelo»**: el identificador es erróneo o el modelo está retirado; elija un modelo de la lista.
- **«cannot read images»**: elija DeepSeek V4.1 Flash como modelo del chat.
- **«The answer was cut at max_tokens»**: aumente la longitud máxima de una respuesta.
- **«The content review of DeepSeek refused the answer»**: DeepSeek filtra algunos temas; reformule.
- Registros: Ajustes → Supervisión, los registros de la integración. Nunca comparta su clave de API.
