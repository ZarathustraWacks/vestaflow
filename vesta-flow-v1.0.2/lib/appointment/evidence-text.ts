/** Provider redaction notices are missing content, never customer statements. */
export const hiddenEvidenceText=(value:unknown)=>/\b(?:body|message(?: body)?|content)\s+(?:is\s+)?hidden\s+for\s+privacy\s+reasons\b/i.test(String(value??'').replace(/<[^>]*>/g,' ').replace(/\s+/g,' '));
