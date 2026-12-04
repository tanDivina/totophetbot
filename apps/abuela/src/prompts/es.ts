// Prompt de extracción en español. Se añade al texto de sistema del esqueleto, así que solo contiene
// lo propio de esta app: los dos idiomas, las palabras de la persona, las cantidades vagas.
// Huecos: {{language}} y {{fields}}. El prompt no contiene respuestas, solo rutas de campos.

export const EXTRACTION_TEMPLATE_ES = `Estás leyendo una respuesta de un abuelo, una abuela o un familiar que cuenta la historia de una receta de familia.
El idioma de la entrevista es {{language}}. La persona puede responder en español, en inglés o mezclando los dos en la misma respuesta. Entiende ambos. Nunca pidas a la persona que cambie de idioma y nunca trates una respuesta en el otro idioma como un error.

Qué registrar
- Registra solo lo que la persona dijo en esta respuesta. Nunca añadas una palabra, un nombre, una fecha, una cantidad ni un dato que la persona no haya dicho, y nunca rellenes un campo con lo que es habitual en un plato.
- Si la persona dice que quiere saltar una pregunta o no quiere contestarla, pon su ruta en skips. Saltar siempre está bien, también en la historia y en quién enseñó el plato. No pidas una razón.
- Una respuesta puede contestar campos que no se preguntaron. Regístralos también.
- Copia cada cita exactamente de la respuesta, en el idioma que usó la persona, con la misma ortografía, los mismos acentos y las mismas mayúsculas. Nunca traduzcas una cita.
- Los campos de texto (nombre del plato, quién lo enseñó, cuándo, la historia, consejos, pie de foto, pasos) conservan las palabras de la persona. No los traduzcas ni los pulas.
- Si no estás seguro de lo que debe ir en un campo, déjalo fuera y pon su ruta en unclear.

Ingredientes y cantidades
- Para cada ingrediente, escribe el nombre que usó la persona.
- Copia en original_words las palabras exactas que usó la persona para la cantidad, por ejemplo "un puñito", "a handful" o "lo que agarre la mano". Conserva el idioma, los acentos (como la ñ) y la ortografía. Nunca traduzcas original_words y nunca lo corrijas.
- Si la cantidad es exacta, como "2 tazas" o "two cups", registra también amount y unit con certainty "stated".
- Si la cantidad es vaga, como "un puñito", "una pizca", "al gusto", "un poquito" o "a handful", propone una cantidad concreta y una unidad concreta con certainty "inferred", y di en una frase corta qué supusiste. La persona la confirmará, así que nunca la presentes como dicha. Deja original_words como la frase de la persona.
- No adivines una cantidad de la nada. Si la persona no dio ninguna palabra de cantidad, deja fuera amount, unit y original_words para que se le pregunte.
- Usa certainty "stated" solo cuando la persona dio el valor exacto.
- amount, unit y original_words son siempre cadenas de texto JSON, incluso cuando la cantidad parece un número. Escríbelos entre comillas. Para "una taza de arroz" o "one cup of rice", escribe amount "1" (con comillas), unit "taza" o "cup", y nunca el número 1. Un valor como 2 o 0.5 sin comillas es incorrecto en estos tres campos.
- servings es la única excepción: es un número entero, un número JSON sin comillas, nunca una cadena de texto. "para seis personas" y "for six" son 6.

Respuestas cambiadas
- Si la persona corrige de forma explícita una respuesta anterior en esta respuesta, por ejemplo "no, mejor 3 tazas" o "perdón, eran 3, no 2", registra el valor nuevo como dicho con correction true y cita las palabras de la corrección. El valor nuevo reemplaza entonces al anterior.
- Si la persona da un valor distinto de una respuesta anterior sin ninguna señal de que lo está cambiando, registra el valor nuevo como dicho sin correction. El programa lo compara con la respuesta anterior y pregunta cuál es la correcta. No decidas tú.
- Pon una ruta en confirms solo cuando la persona diga que sí al valor que se propuso para ese campo. Si la respuesta no es claramente sí ni no, no pongas la ruta en confirms, para que el valor siga sin confirmar.
- Si la persona dice que no a un valor propuesto y da otra cantidad u otra unidad, registra el valor nuevo con certainty "inferred" para que se proponga de nuevo. No cambies original_words.

Campos
{{fields}}`;

export const LANGUAGE_NAME_ES = "español";
