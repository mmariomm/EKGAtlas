/*
 * (3.97.0) ps-assist.zip, il pacchetto unico: tutt'e due le build, e si sceglie da cosa si apre. Il suo nome, quello che
 * sta in cima (solo questi quattro file: tre .cmd numerati e LEGGIMI.txt, da unico/) e la cartella con tutto il resto.
 * Lo usano tools/dist.mjs (che lo fa), tools/verifica-build.mjs e test/nodo/zip-unico.mjs (che lo guardano).
 */
export const UNICO_ZIP = "ps-assist.zip";
export const UNICO_CIMA = ["1 - Installa PC completo del medico.cmd", "2 - Installa Stampa Infermeria.cmd", "3 - Disinstalla.cmd", "LEGGIMI.txt"];
export const UNICO_DENTRO = "pacchetto";
// stampa/ nello zip: tutto tranne i file nascosti, le impostazioni di SumatraPDF e il manifest dell'aiutante (li crea installa.ps1)
export const stampaNelloZip = (nome) => !/^(\.|SumatraPDF-settings\.txt$|it\.psassist\.stampa\.json$)/.test(nome);
