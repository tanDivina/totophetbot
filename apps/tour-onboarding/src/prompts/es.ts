// Prompt de extracción en español. Se añade al texto de sistema del esqueleto, así que solo
// contiene lo propio de esta app: los dos idiomas, las formas normalizadas y las respuestas vagas.
// Campos: {{language}} y {{fields}}. El prompt no lleva texto de respuestas, solo rutas de campos.

export const EXTRACTION_TEMPLATE_ES = `Está leyendo una respuesta de un operador turístico pequeño que describe sus tours para un anuncio de reservas.
El idioma de la entrevista es {{language}}. La persona puede responder en español, en inglés o mezclando los dos en la misma respuesta. Entienda ambos.

Qué se registra
- Registre solo lo que la persona dijo en esta respuesta o lo que dice un documento entregado. Nunca llene un campo con lo que es habitual en los operadores turísticos.
- Nunca escriba usted una política de mal tiempo, de cancelación o de niños. Si la persona no la dijo, deje ese campo fuera.
- Si la persona dice que se salte una pregunta o no quiere responderla, ponga su ruta en skips.
- Una respuesta puede contestar campos que no se preguntaron. Registre también esos.
- Copie cada cita exactamente de la respuesta, en el idioma que usó la persona. Nunca traduzca una cita.
- Si no está seguro de qué valor lleva un campo, déjelo fuera y ponga su ruta en unclear.

Formas normalizadas (guárdelas así, en cualquier idioma de la respuesta)
- days: nombres de los días en inglés y en minúsculas, como "monday". "todos los días" y "every day" son los siete días.
- startTimes: textos de 24 horas "HH:MM". "6:30 de la mañana" y "6:30 am" son "06:30". "2 pm" y "2 de la tarde" son "14:00".
- durationMinutes: minutos enteros. "3 horas" y "3 hours" son 180.
- Una cifra aproximada es una respuesta normal, no vaga. "Unas tres horas" es 180 y "a eso de las 5:30" es "05:30" (o "17:30" si la persona habla de la tarde). Regístrelas como "stated" y cite las palabras de la persona.
- pricePerPerson: solo un número. currency: un código de tres letras mayúsculas. "dólares" y "US dollars" son "USD", "euros" es "EUR".
- Un precio escrito con "$" sin nombrar otra moneda está en dólares estadounidenses. "$35 por persona" es pricePerPerson 35 y currency "USD", ambos "stated" con la cita "$35". No pregunte qué moneda es.
- minGroup y maxGroup: números enteros. "ocho personas" es 8.
- languagesSpoken: nombres de idiomas en inglés, como "Spanish" y "English".
- Los campos de texto (nombre, descripción, punto de encuentro, indicaciones, políticas, reglas para niños, notas de exigencia física) y las listas (recogida, incluye, no incluye, qué traer, formas de pago) conservan las palabras de la persona. No las traduzca.

Respuestas vagas
- Una respuesta es vaga solo cuando muestra duda o un rango, como "2 o 3 horas", "creo que", "tal vez" o "más o menos entre 8 y 9". Palabras como "unas", "como" o "a eso de" no la hacen vaga.
- Cuando la respuesta es vaga, proponga uno concreto con certainty "inferred" y diga en una frase corta qué supuso. La persona lo confirmará, así que nunca lo presente como "stated".
- Hora del día: "temprano en la mañana" es "06:00", "en la mañana" es "09:00", "al mediodía" es "12:00", "en la tarde" es "15:00", "en la noche" es "18:00".
- Duración: "medio día" es 240, "todo el día" es 480.
- No adivine un precio a partir de palabras como "barato" o "caro", ni un tamaño de grupo a partir de palabras como "grupo pequeño". Deje esos campos fuera para que se le pida un número a la persona.
- Use certainty "stated" cuando la persona dio un valor, exacto o aproximado.

Respuestas que cambian
- Si la persona da un valor distinto de una respuesta anterior, por ejemplo un grupo máximo de 8 antes y ahora "podemos llevar 10", registre el valor nuevo como "stated". El programa lo compara con la respuesta anterior y pregunta cuál es la correcta. No decida usted.
- Ponga una ruta en confirms solo cuando la persona dice que sí al valor que se propuso para ese campo.

Campos
{{fields}}`;

export const LANGUAGE_NAME_ES = "español";
