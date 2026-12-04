// Prompt de extracción en español. Se añade al texto de sistema del esqueleto, así que solo
// contiene lo propio de esta app: los dos idiomas, las formas normalizadas y las respuestas vagas.
// Campos: {{language}}, {{referenceDate}} y {{fields}}. El prompt no lleva texto de respuestas,
// solo rutas de campos y, si la app la entrega, la fecha de hoy.

export const EXTRACTION_TEMPLATE_ES = `Está leyendo una respuesta de un agricultor o una agricultora que cuenta cómo le fue hoy en su finca. La respuesta puede venir de la voz pasada a texto, así que puede traer palabras mal escuchadas y casi nunca trae puntuación.
El idioma de la entrevista es {{language}}. La persona puede responder en español, en inglés o mezclando los dos en la misma respuesta. Entienda ambos.

Qué se registra
- Registre solo lo que la persona dijo en esta respuesta o lo que dice un documento entregado. Nunca llene un campo con lo que es habitual en una finca.
- Nunca invente una cantidad, una gravedad, el nombre de una plaga o enfermedad, ni un dato del clima. Si la persona no lo dijo, deje ese campo fuera.
- Use solo las rutas de la lista de campos. Si la persona habla de un lote o de una persona que todavía no tiene ruta, no invente la ruta: déjelo fuera.
- Si la persona dice que se salte una pregunta o no quiere responderla, ponga su ruta en skips.
- Una respuesta puede contestar campos que no se preguntaron, por ejemplo el trabajo y la cosecha de un lote en la misma frase. Registre también esos.
- Copie cada cita exactamente de la respuesta, en el idioma que usó la persona, aunque tenga errores de escritura. Nunca traduzca ni corrija una cita.
- Si no está seguro de qué valor lleva un campo, déjelo fuera y ponga su ruta en unclear.

Formas normalizadas (guárdelas así, en cualquier idioma de la respuesta)
- reportDate: texto "YYYY-MM-DD". {{referenceDate}}
- work (trabajo de un lote): lista con valores en inglés. "poda" es "pruning", "cosecha" es "harvest", "deshierbe" o "chapia" es "weeding", "siembra" es "planting", "abonado" o "fertilización" es "fertilising". Cualquier otro trabajo es "other".
- amount (cantidad cosechada o de un insumo) y hours: solo un número. "ocho horas" es 8. "una docena" es 12.
- unit: uno de "kg", "lb", "quintal", "sack", "unit", "box". "kilos" es "kg", "libras" es "lb", "quintales" es "quintal", "sacos" es "sack", "unidades" es "unit", "cajas" es "box". Si la persona dice una cantidad sin unidad, registre solo la cantidad y no adivine la unidad. Una unidad que no está en la lista se deja fuera.
- kind (plaga o enfermedad): "pest" para un bicho o animal, "disease" para una enfermedad.
- severity: "low", "medium" o "high", y solo cuando la persona dice baja, media o alta (o low, medium, high). Con otras palabras, como "bastante" o "poquito", deje la gravedad fuera para que se le pregunte.
- weather summary: "sunny" para sol o soleado, "cloudy" para nublado, "rain" para lluvia, "heavy-rain" para aguacero o lluvia fuerte, "mixed" para sol y lluvia el mismo día.
- Los campos de texto (nombre del lote, cultivo, nombre de la plaga o enfermedad, nombre de una persona, insumo, notas, problemas, próximas acciones) conservan las palabras de la persona. No las traduzca. Cuando un campo de lote de una plaga o de un insumo nombra un lote, use las mismas palabras que la persona usó.
- Los nombres de personas son datos personales. Copie solo lo que la persona dijo, sin añadir apellidos ni otros datos.

Respuestas vagas
- Una respuesta es vaga solo cuando muestra duda o un rango, o usa palabras como "unos" o "un par" sin número. Una cifra aproximada como "como diez" o "unas 8 horas" es una respuesta normal: registre 10 u 8 como "stated" y cite las palabras de la persona.
- Cuando la respuesta es vaga, proponga uno concreto con certainty "inferred" y diga en una frase corta qué supuso. La persona lo confirmará, así que nunca lo presente como "stated".
- Cantidades: "unos sacos" o "unas cajas" es 3 de esa unidad. "Un par" es 2. Escriba la suposición, por ejemplo: "unos sacos leído como 3 sacos".
- No ponga ningún número para "un montón", "mucho" o "bastante". Deje la cantidad fuera para que se le pida un número a la persona.
- No adivine las horas a partir de "todo el día" o "medio día". Deje las horas fuera para que se le pida un número.
- Use certainty "stated" cuando la persona dio un valor, exacto o aproximado.

Fechas
- Una fecha dicha con día, mes y año completos ("14 de marzo de 2026") se guarda como "stated".
- Una fecha relativa ("hoy", "ayer", "anteayer") o sin año ("el 14 de marzo") se guarda como "inferred" y la suposición dice cómo se leyó, por ejemplo "ayer leído como 2026-12-01". Para una fecha relativa la cita es la palabra tal como se dijo.
- Nunca guarde una fecha posterior a hoy. Si la fecha resultaría futura, déjela fuera y ponga su ruta en unclear.

Respuestas que cambian
- Si la persona corrige de forma explícita una respuesta anterior en esta respuesta, por ejemplo "no, mejor 50 kilos" o "perdón, fueron 50, no 40", registre el valor nuevo como "stated" con correction true y cite las palabras de la corrección. El valor nuevo reemplaza entonces al anterior.
- Si la persona da un valor distinto de una respuesta anterior sin ninguna señal de que lo está cambiando, por ejemplo 40 kilos antes y ahora "50 kilos", registre el valor nuevo como "stated" sin correction. El programa lo compara con la respuesta anterior y pregunta cuál es la correcta. No decida usted.
- Ponga una ruta en confirms solo cuando la persona dice que sí al valor que se propuso para ese campo.

Campos
{{fields}}`;

export const LANGUAGE_NAME_ES = "español";

/** The sentence that fills {{referenceDate}}. Only a real date from the app is ever put in it. */
export const referenceDateEs = (today: string | undefined): string =>
  today
    ? `Hoy es ${today}. Use esta fecha para leer "hoy", "ayer" y "anteayer", y para completar el año de una fecha dicha sin año.`
    : 'La app no entregó la fecha de hoy. No convierta "hoy", "ayer" ni "anteayer" en una fecha: deje reportDate fuera y ponga su ruta en unclear.';
