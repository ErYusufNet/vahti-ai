/** Tietoturvasivun kielikohtainen polku: /fi/tietoturva, /en/security. (Käytetään myös client-komponenteissa.) */
export const securityPath = (locale: string) => (locale === "fi" ? "/tietoturva" : "/security");
