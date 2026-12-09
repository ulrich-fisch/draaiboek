// Draaiboek: starting-point contract templates (English + Afrikaans). Plain language, South African context, POPIA consent included.
// They are not legal advice: the app tells users to have their own versions checked.
// Placeholders: {company} {company_reg} {person} {project} {role} {fee} {dates} {location} {address} {terms} {purpose} {today}
(function () {
  const T = {
    crew: {
      fields: ['role', 'fee', 'dates', 'terms'],
      en: { title: 'Crew deal memo', body: `CREW DEAL MEMO

Between {company} {company_reg} ("the Production Company") and {person} ("the Crew Member").

1. Engagement. The Production Company engages the Crew Member as {role} on the production "{project}" ("the Production").
2. Dates. Work will take place on {dates}. Any change to the dates will be agreed beforehand in writing (email or message is fine).
3. Fee. The fee is {fee}. The Crew Member invoices the Production Company after the work is done. Payment is made within {terms} days of receiving a valid invoice. The Crew Member is an independent contractor and is responsible for their own tax.
4. Working day. A standard shoot day is 10 hours plus a 1-hour meal break. Overtime, travel and per diems are paid only as agreed in writing beforehand.
5. Cancellation. If the Production Company cancels a confirmed day less than 48 hours before call time, 50% of that day's fee is still paid.
6. Equipment. Equipment the Crew Member supplies stays their property and is their responsibility, unless a separate rental is agreed.
7. Work product. Everything the Crew Member creates for the Production belongs to the Production Company once paid for. The Crew Member may use short clips or stills in their own portfolio after the Production is released, with credit.
8. Confidentiality. The Crew Member keeps the script, story and anything learned on set confidential and does not post about the Production on social media without permission.
9. Safety. The Crew Member follows the safety instructions on set and reports any unsafe situation straight away.
10. Personal information (POPIA). The Crew Member agrees that the Production Company may use their name, contact details and banking details to run the Production, pay them and give credit. It will not be shared for any other purpose.

Signed on {today}.` },
      af: { title: 'Spanooreenkoms', body: `SPANOOREENKOMS

Tussen {company} {company_reg} ("die Produksiemaatskappy") en {person} ("die Spanlid").

1. Aanstelling. Die Produksiemaatskappy stel die Spanlid aan as {role} op die produksie "{project}" ("die Produksie").
2. Datums. Die werk vind plaas op {dates}. Enige verandering aan die datums word vooraf skriftelik ooreengekom (’n e-pos of boodskap is genoeg).
3. Fooi. Die fooi is {fee}. Die Spanlid faktureer die Produksiemaatskappy nadat die werk gedoen is. Betaling geskied binne {terms} dae na ontvangs van ’n geldige faktuur. Die Spanlid is ’n onafhanklike kontrakteur en is self verantwoordelik vir belasting.
4. Werksdag. ’n Standaard skietdag is 10 uur plus ’n etensbreek van 1 uur. Oortyd, reis en daaglikse toelaes word net betaal soos vooraf skriftelik ooreengekom.
5. Kansellasie. As die Produksiemaatskappy ’n bevestigde dag minder as 48 uur voor roeptyd kanselleer, word 50% van daardie dag se fooi steeds betaal.
6. Toerusting. Toerusting wat die Spanlid voorsien, bly sy of haar eiendom en verantwoordelikheid, tensy ’n aparte huur ooreengekom word.
7. Werk. Alles wat die Spanlid vir die Produksie skep, behoort aan die Produksiemaatskappy sodra daarvoor betaal is. Die Spanlid mag kort snitte of stilfoto’s in sy of haar eie portefeulje gebruik nadat die Produksie uitgereik is, met erkenning.
8. Vertroulikheid. Die Spanlid hou die draaiboek, storie en enigiets wat op stel geleer word vertroulik en plaas nie sonder toestemming oor die Produksie op sosiale media nie.
9. Veiligheid. Die Spanlid volg die veiligheidsinstruksies op stel en meld enige onveilige situasie dadelik aan.
10. Persoonlike inligting (POPIA). Die Spanlid stem in dat die Produksiemaatskappy sy of haar naam, kontakbesonderhede en bankbesonderhede mag gebruik om die Produksie te bestuur, hom of haar te betaal en erkenning te gee. Dit word vir geen ander doel gedeel nie.

Geteken op {today}.` },
    },
    talent: {
      fields: ['role', 'fee', 'dates'],
      en: { title: 'Talent release', body: `TALENT AGREEMENT AND RELEASE

Between {company} {company_reg} ("the Production Company") and {person} ("the Performer").

1. Role. The Performer will appear as {role} in the production "{project}" ("the Production") on {dates}.
2. Fee. The Performer is paid {fee}, which covers the work and the rights below. Payment is made within 30 days of the shoot or of receiving an invoice.
3. Rights. The Performer gives the Production Company permission to record their image, voice and performance, and to edit, use, broadcast, stream and promote the Production (including trailers, stills and behind-the-scenes material) in any media, worldwide, for as long as the Production is used.
4. Credit. The Performer will be credited by name if the Production has credits for this kind of role.
5. Promotion. The Performer may share official promotional material once it is publicly released. They do not share unreleased material or story details before release.
6. Conduct and safety. The Performer follows the director's and safety officer's instructions. Stunts, intimacy or nudity are only done if separately agreed in writing beforehand.
7. Minors. If the Performer is under 18, a parent or guardian signs this agreement on their behalf and is present or available during the shoot.
8. Personal information (POPIA). The Performer agrees that the Production Company may use their name, contact details and the recordings described above for the Production, its promotion and payment. Their personal details will not be shared for any other purpose.

Signed on {today}.` },
      af: { title: 'Talentvrywaring', body: `TALENTOOREENKOMS EN VRYWARING

Tussen {company} {company_reg} ("die Produksiemaatskappy") en {person} ("die Kunstenaar").

1. Rol. Die Kunstenaar verskyn as {role} in die produksie "{project}" ("die Produksie") op {dates}.
2. Fooi. Die Kunstenaar word {fee} betaal, wat die werk en die regte hieronder dek. Betaling geskied binne 30 dae na die skiet of na ontvangs van ’n faktuur.
3. Regte. Die Kunstenaar gee die Produksiemaatskappy toestemming om sy of haar beeld, stem en vertolking op te neem, en om die Produksie (insluitend lokprente, stilfoto’s en agter-die-skerms-materiaal) in enige medium, wêreldwyd, te redigeer, gebruik, uit te saai, te stroom en te bemark vir so lank as wat die Produksie gebruik word.
4. Erkenning. Die Kunstenaar word by name erken as die Produksie erkennings vir hierdie soort rol het.
5. Bemarking. Die Kunstenaar mag amptelike promosiemateriaal deel sodra dit publiek uitgereik is. Hy of sy deel nie onuitgereikte materiaal of storiebesonderhede voor die uitreiking nie.
6. Gedrag en veiligheid. Die Kunstenaar volg die regisseur en veiligheidsbeampte se instruksies. Toertjies, intimiteit of naaktheid word slegs gedoen as dit vooraf apart skriftelik ooreengekom is.
7. Minderjariges. As die Kunstenaar onder 18 is, teken ’n ouer of voog hierdie ooreenkoms namens hom of haar en is teenwoordig of beskikbaar tydens die skiet.
8. Persoonlike inligting (POPIA). Die Kunstenaar stem in dat die Produksiemaatskappy sy of haar naam, kontakbesonderhede en die opnames hierbo beskryf vir die Produksie, die bemarking daarvan en betaling mag gebruik. Persoonlike besonderhede word vir geen ander doel gedeel nie.

Geteken op {today}.` },
    },
    location: {
      fields: ['location', 'address', 'dates', 'fee'],
      en: { title: 'Location agreement', body: `LOCATION AGREEMENT

Between {company} {company_reg} ("the Production Company") and {person} ("the Owner"), who confirms they are allowed to give permission for this property.

1. Property. {location}, {address} ("the Property").
2. Permission. The Owner gives the Production Company, its crew, cast and equipment access to the Property for the production "{project}" on {dates}, including time to set up and pack up.
3. Fee. The location fee is {fee}, paid within 14 days after the last day on the Property unless agreed otherwise.
4. Recording. The Production Company may film, photograph and record the Property (inside and outside, including its name and signs if visible) and use the recordings in the production and its promotion in any media, worldwide, without further payment.
5. Care. The Production Company leaves the Property in the condition it found it. Anything moved is put back. Any damage caused by the Production is repaired or paid for.
6. Insurance and safety. The Production Company is responsible for the safety of its own people on the Property and carries its own insurance.
7. Neighbours and access. The Owner tells the Production Company about any rules of the estate, building or neighbours that apply to filming. Any permits needed from the municipality are arranged by the Production Company.
8. Personal information (POPIA). The Owner agrees that the Production Company may keep their name and contact details for this Production and for any reshoots. They will not be shared for any other purpose.

Signed on {today}.` },
      af: { title: 'Liggingooreenkoms', body: `LIGGINGOOREENKOMS

Tussen {company} {company_reg} ("die Produksiemaatskappy") en {person} ("die Eienaar"), wat bevestig dat hy of sy toestemming vir hierdie eiendom mag gee.

1. Eiendom. {location}, {address} ("die Eiendom").
2. Toestemming. Die Eienaar gee die Produksiemaatskappy, sy span, spelers en toerusting toegang tot die Eiendom vir die produksie "{project}" op {dates}, insluitend tyd om op te stel en in te pak.
3. Fooi. Die liggingfooi is {fee}, betaalbaar binne 14 dae na die laaste dag op die Eiendom tensy anders ooreengekom.
4. Opname. Die Produksiemaatskappy mag die Eiendom (binne en buite, insluitend sy naam en tekens indien sigbaar) verfilm, fotografeer en opneem, en die opnames in die produksie en die bemarking daarvan in enige medium, wêreldwyd, sonder verdere betaling gebruik.
5. Sorg. Die Produksiemaatskappy laat die Eiendom in dieselfde toestand as wat hy dit gekry het. Enigiets wat geskuif is, word teruggesit. Enige skade wat die Produksie veroorsaak, word herstel of betaal.
6. Versekering en veiligheid. Die Produksiemaatskappy is verantwoordelik vir die veiligheid van sy eie mense op die Eiendom en het sy eie versekering.
7. Bure en toegang. Die Eienaar lig die Produksiemaatskappy in oor enige reëls van die landgoed, gebou of bure wat op verfilming van toepassing is. Enige permitte wat van die munisipaliteit nodig is, word deur die Produksiemaatskappy gereël.
8. Persoonlike inligting (POPIA). Die Eienaar stem in dat die Produksiemaatskappy sy of haar naam en kontakbesonderhede vir hierdie Produksie en enige herskiet mag hou. Dit word vir geen ander doel gedeel nie.

Geteken op {today}.` },
    },
    extras: {
      fields: ['dates', 'fee'],
      en: { title: 'Extras release', body: `EXTRAS RELEASE

I, {person}, agree to appear as an extra (background performer) in the production "{project}" of {company} on {dates}.

1. I give {company} permission to record my image and voice and to use the recordings in the production and its promotion in any media, worldwide.
2. I am paid {fee} for my time, which covers these rights.
3. I follow the instructions of the crew on set and keep the story and anything I see on set to myself until the production is released.
4. I am 18 or older, or my parent or guardian signs for me.
5. POPIA: I agree that {company} may keep my name and contact details for this production and to pay me. They will not be shared for any other purpose.

Signed on {today}.` },
      af: { title: 'Ekstrasvrywaring', body: `EKSTRASVRYWARING

Ek, {person}, stem in om as ’n ekstra (agtergrondspeler) te verskyn in die produksie "{project}" van {company} op {dates}.

1. Ek gee {company} toestemming om my beeld en stem op te neem en die opnames in die produksie en die bemarking daarvan in enige medium, wêreldwyd, te gebruik.
2. Ek word {fee} vir my tyd betaal, wat hierdie regte dek.
3. Ek volg die span se instruksies op stel en hou die storie en enigiets wat ek op stel sien vir myself totdat die produksie uitgereik is.
4. Ek is 18 of ouer, of my ouer of voog teken namens my.
5. POPIA: Ek stem in dat {company} my naam en kontakbesonderhede vir hierdie produksie en om my te betaal mag hou. Dit word vir geen ander doel gedeel nie.

Geteken op {today}.` },
    },
    nda: {
      fields: ['purpose'],
      en: { title: 'Confidentiality agreement (NDA)', body: `CONFIDENTIALITY AGREEMENT

Between {company} {company_reg} ("the Company") and {person} ("the Recipient").

1. Purpose. The Company shares information with the Recipient for: {purpose} ("the Purpose").
2. Confidential information. This includes scripts, treatments, story ideas, budgets, schedules, footage, client names and any other information about the Company's productions that is not public.
3. Keeping it confidential. The Recipient uses the information only for the Purpose, does not share it with anyone else (including on social media) without written permission, and keeps it safe.
4. Exceptions. This does not apply to information that is already public, that the Recipient already had, or that must be disclosed by law.
5. Return. When asked, the Recipient returns or deletes the information.
6. Duration. These obligations last for 3 years from the date of signing, or until the information becomes public through the Company.
7. Personal information (POPIA). The Recipient agrees that the Company may keep their name and contact details in connection with this agreement.

Signed on {today}.` },
      af: { title: 'Vertroulikheidsooreenkoms (NDA)', body: `VERTROULIKHEIDSOOREENKOMS

Tussen {company} {company_reg} ("die Maatskappy") en {person} ("die Ontvanger").

1. Doel. Die Maatskappy deel inligting met die Ontvanger vir: {purpose} ("die Doel").
2. Vertroulike inligting. Dit sluit in draaiboeke, behandelings, storie-idees, begrotings, skedules, beeldmateriaal, kliëntname en enige ander inligting oor die Maatskappy se produksies wat nie publiek is nie.
3. Vertroulik hou. Die Ontvanger gebruik die inligting slegs vir die Doel, deel dit nie sonder skriftelike toestemming met enigiemand anders nie (ook nie op sosiale media nie) en hou dit veilig.
4. Uitsonderings. Dit geld nie vir inligting wat reeds publiek is, wat die Ontvanger reeds gehad het, of wat deur die wet bekend gemaak moet word nie.
5. Teruggee. Wanneer gevra, gee die Ontvanger die inligting terug of skrap dit.
6. Duur. Hierdie verpligtinge geld vir 3 jaar vanaf die datum van ondertekening, of totdat die inligting deur die Maatskappy publiek gemaak word.
7. Persoonlike inligting (POPIA). Die Ontvanger stem in dat die Maatskappy sy of haar naam en kontakbesonderhede in verband met hierdie ooreenkoms mag hou.

Geteken op {today}.` },
    },
  };
  window.ContractTemplates = T;
})();
