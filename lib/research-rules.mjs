// These conditional research notes cite their individual primary authorities.
// They remain available when model generation or citation review is unavailable.
const issueRules=[
 {matches:q=>/\b(?:car|jeep|private vehicle)\b/i.test(q)&&/\b(?:passenger|occupant|sitting|seated|riding|travell?ing)\b/i.test(q)&&/\b(?:compensation|claim|recover|insured|insurance|eligible|damages|hurt|injured)\b/i.test(q),
  notes:[
   ['answer','An injured passenger may bring a claim before the Motor Accident Claims Tribunal under Section 166. A family relationship to the registered owner does not by itself defeat the claim. Whether an insurer must pay depends on the applicable policy and statutory rules.',['mva-166','passi','sukumarbai']],
   ['law','For an applicable Section 164 claim, the fixed amount for qualifying grievous hurt is ₹2.5 lakh without proof of negligence. Accepting Section 164 compensation through the Section 149 procedure causes the Section 166 claim petition to lapse.',['mva-164','mva-166']],
   ['cases','In Balakrishnan, the Supreme Court distinguished a private-car package policy covering occupants from an Act-only policy and required scrutiny of the actual contract. In Sukumarbai, it confirmed that Act-only insurance does not automatically cover a gratuitous private-car occupant.',['balakrishnan','sukumarbai']],
   ['cases','Passi Lamu Sherpa is a persuasive Sikkim High Court decision about a wife riding in a car owned and driven by her husband. The court considered the actual insurance contract. Apply the Supreme Court’s distinction between passenger status and insured risk before drawing a coverage conclusion.',['passi','sukumarbai']],
   ['analysis','Under the fault-based route, check how the crash happened and whether the driver acted in the course of employment or for the owner’s purposes with the owner’s consent. In Pushpabai, the physical circumstances of a car striking a tree supported an inference of negligence. The inference depends on the evidence in the particular case.',['mva-166','pushpabai','pushpabai-owner']]
  ],missing:['What injuries are documented, and when did the accident occur?','Was the policy Act-only, a package policy, or endorsed for passengers?','Who was driving, what relationship did the driver have to the owner, and what does the accident report show?']},
 {matches:q=>/\b(?:limitation|time[ -]?barred|deadline|six months|beyond six months)\b/i.test(q)&&/\b(?:accident|mact|section 166|motor vehicle)\b/i.test(q),
  notes:[
   ['answer','The accident and filing dates alone do not establish the result without checking the applicable version of Section 166(3), any police report treated as a claim, and the effect of relevant court orders.',['mva-166','ayiti','mva-2026']],
   ['law','The 2019 amendment introduced a six-month period. The amendment effective 15 August 2026 adds a further period of up to twelve months for sufficient cause. Check the application of the amendment to the dates in the question before calculating a deadline.',['mva-166','mva-2026','mva-2026-commencement']],
   ['cases','In Ayiti Navaneetha the Supreme Court issued an interim direction against dismissing claims on Section 166(3) limitation grounds during the pendency of the batch.',['ayiti']]
  ],missing:['Has a Section 159 accident report reached the Tribunal, and on what date?','What later orders or applicable transitional rules affect this claim?']},
 {matches:q=>/\b(?:section|sections|s\.)\s*(?:149|150)\b/i.test(q)&&/\b(?:insurer|insurance|award|satisfy|renumbered)\b/i.test(q),
  notes:[
   ['answer','Under the substituted insurance chapter, Section 149 deals with insurer settlement and Section 150 governs the duty to satisfy qualifying third-party judgments and awards. The change commenced on 1 April 2022. Older references to Section 149 require checking the version in force for the accident and policy.',['mva-149-150','mva-commencement','mva-147']]
  ],missing:['When were the accident and the insurance policy?']},
 {matches:q=>/\b(?:functional|medical|permanent)\s+disability\b/i.test(q)&&/\b(?:earning|compensation|mact|claim)\b/i.test(q),
  notes:[
   ['answer','Medical disability and loss of earning capacity are assessed separately. The Tribunal examines how the injury affects the claimant’s actual work and earning ability.',['pappu']]
  ],missing:['What work did the claimant do, and what limitations does the medical evidence establish?']}
];

export function conditionalResearch(question,authorities){
 const refs=new Map(authorities.filter(source=>source.authorityId).map(source=>[source.authorityId,`S${source.id}`]));
 const applicable=issueRules.filter(rule=>rule.matches(question));
 const claims=applicable.flatMap(rule=>rule.notes.flatMap(([section,text,ids])=>{
  if(!ids.every(id=>refs.has(id)))return [];
  return [{section,text,references:ids.map(id=>refs.get(id))}];
 }));
 return {claims,missing:claims.length?[...new Set(applicable.flatMap(rule=>rule.missing))]:[]};
}
