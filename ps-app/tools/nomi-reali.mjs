/*
 * The real names and numbers that esempi.mjs replaces and verifica-esempi.mjs
 * forbids. This repo is PUBLIC, so they live in a private JSON file outside it:
 * PSA_NOMI_REALI, or ~/.psassist/nomi-reali.json.
 *   { pazienti, personale, utenze, numeri, negati: [..], sostituzioni: { vero: finto },
 *     originali: { pagina: file } }
 */
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const FILE = process.env.PSA_NOMI_REALI || join(homedir(), ".psassist", "nomi-reali.json");

export const leggiPrivato = () => (existsSync(FILE) ? JSON.parse(readFileSync(FILE, "utf8")) : null);

const letterale = (s) => s.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
export const parola = (s) => new RegExp(`\\b${letterale(s)}\\b`, "i");

export const regolePrivate = (p) => (p ? [
  ...p.pazienti.map((s) => [new RegExp(letterale(s), "i"), "cognome di un paziente"]),
  ...p.personale.map((s) => [new RegExp(letterale(s), "i"), "nome di un operatore"]),
  ...p.utenze.map((s) => [parola(s), "utenza di un operatore"]),
  ...p.numeri.map((s) => [new RegExp(letterale(s)), "numero reale"]),
] : []);
