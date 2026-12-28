const amendment='https://indiacode.gov.in/server/api/core/bitstreams/d9674662-a4d3-4665-b147-12dd237a2f23/content';
const act2026='https://consumeraffairs.gov.in/public/upload/files/2026.4.8%20Jan%20Vishwas%20Act%202026_1777014709.pdf';
const commencement='https://egazette.gov.in/WriteReadData/2022/233754.pdf';

// Editorial summaries are kept separate from the original, linked PDF pages.
export const authorities=[
 {id:'mva-3',type:'act',title:'Motor Vehicles Act, 1988 · Section 3',sections:[3],topics:['driving licence','driver licence','license','learner','transport vehicle'],
  url:'https://indiacode.gov.in/server/api/core/bitstreams/e36db003-a500-4cf2-aaa3-05b529659cd2/content#page=11',page:11,
  text:'Section 3(1) requires an effective driving licence authorising the driver to drive the vehicle in a public place. The additional transport-vehicle entitlement requirement excepts a motor cab or motorcycle hired for the driver’s own use or rented under a scheme under section 75(2). Section 3(2) leaves the conditions for instruction in driving to Central Government rules.'},
 {id:'mva-147',type:'act',title:'Motor Vehicles Act · Section 147 (substituted text)',sections:[147],topics:['insurance','insurer','act only','package policy','passenger','occupant','coverage','third party'],
  effectiveFrom:'2022-04-01',url:amendment+'#page=20',page:20,
  text:'Section 147 prescribes the statutory minimum motor insurance requirements. Coverage turns on the statutory risk and any wider terms the insurer undertook. The amended section 147(4), on the following page, preserves the existing contractual terms and prior Act treatment for policies issued before commencement of the amendment.'},
 {id:'mva-149-150',type:'act',title:'Motor Vehicles Act · Sections 149–150 (substituted text)',sections:[149,150],topics:['insurer','insurance','award','settlement','policy breach','renumbering','old judgment','coverage'],
  effectiveFrom:'2022-04-01',url:amendment+'#page=21',page:21,
  text:'Amended section 149 sets out an insurer settlement offer and the Tribunal process for accepting or rejecting it. Amended section 150 places the duty to satisfy qualifying third-party judgments and awards on the insurer, subject to statutory conditions. The former section 149 concerned the duty to satisfy awards. A reference to section 149 in an older judgment cannot be read as a reference to the present settlement provision.'},
 {id:'mva-commencement',type:'act',title:'Gazette notification S.O. 859(E) · Commencement of 2019 amendments',sections:[147,149,150,164,165,166,168],topics:['commencement','effective date','old judgment','retroactive','renumbering','limitation','accident date'],
  effectiveFrom:'2022-04-01',url:commencement+'#page=2',page:2,
  text:'The Government brought sections 50 to 57 and 93 of the 2019 Amendment Act into force on 1 April 2022. Section 51 substituted the insurance chapter of the principal Act. Section 53 amended section 166. The commencement notice does not by itself resolve which changes apply to a particular earlier accident, earlier policy or pending claim.'},
 {id:'mva-164',type:'act',title:'Motor Vehicles Act · Section 164 (substituted text)',sections:[164],topics:['compensation','grievous hurt','no fault','negligence','injur','accident','death','passenger','occupant','crash','lakh'],
  effectiveFrom:'2022-04-01',url:amendment+'#page=28',page:28,
  text:'Under section 164, where applicable, the owner or authorised insurer is liable for fixed compensation for death or grievous hurt arising out of the use of a motor vehicle. The amount is ₹5 lakh for death, payable to the legal heirs, or ₹2.5 lakh for grievous hurt, payable to the victim. The claimant does not have to plead or prove another person’s fault. Subsection (3) provides for a deduction for compensation paid under another law. The 2026 amendment adds a specific ex gratia exception.'},
 {id:'mva-166',type:'act',title:'Motor Vehicles Act · Sections 165–166 and the Section 164 settlement proviso',sections:[149,164,165,166],topics:['compensation','tribunal','mact','claim','injur','negligence','settlement','passenger','crash','limitation','time barred'],
  effectiveFrom:'2022-04-01',url:amendment+'#page=31',page:31,
  text:'Section 165 covers motor accident claims in the Claims Tribunal, including section 164 claims. Under section 166 the injured person can apply for compensation. The second proviso to section 166(1) says accepting section 164 compensation through the section 149 procedure causes the claim petition to lapse. The 2019 amendment specified six months in section 166(3) and directed the Tribunal under section 166(4) to treat a section 159 accident report as an application. Consult later amendments and judicial orders before advising on a deadline.'},
 {id:'mva-2026',type:'act',title:'Jan Vishwas (Amendment of Provisions) Act, 2026 · Motor Vehicles Act amendments',sections:[164,166,168],topics:['limitation','time barred','six months','delay','grievous hurt','ex gratia','2026','claim deadline'],
  effectiveFrom:'2026-08-15',url:act2026+'#page=73',page:73,
  text:'The inserted section 166(3) proviso permits the Tribunal, on sufficient cause, to entertain a claim within a further period of up to twelve months after the initial six months. Section 164 now preserves ex gratia payments from deduction under subsection (3) and refers to section 116 of the Bharatiya Nyaya Sanhita for grievous hurt. This Gazette page does not establish retroactivity, a current court order’s status, or the deadline for a specific earlier accident.'},
 {id:'mva-2026-commencement',type:'act',title:'Gazette notification S.O. 4100(E) · Commencement of 2026 amendments',
  topics:['limitation','time barred','six months','delay','grievous hurt','commencement','effective date','2026','claim deadline'],effectiveFrom:'2026-08-15',
  url:'https://morth.gov.in/backend/documents/uploaded/S%20O%204100%20dated%2024072026.pdf#page=2',page:2,
  text:'Notification S.O. 4100(E) appoints 15 August 2026 as the date when entry 51 of the Jan Vishwas (Amendment of Provisions) Act, 2026, relating to the Motor Vehicles Act, comes into force. This notice does not establish which changes apply retrospectively.'},
 {id:'ayiti',type:'case',court:'Supreme Court of India',date:'2025-11-04',title:'ICICI Lombard v. Ayiti Navaneetha · Interim order, SLP(C) 8412–8413/2023',sections:[166],
  topics:['limitation','time barred','six months','delay','deadline','interim order','ayiti'],url:'https://api.sci.gov.in/supremecourt/2023/14620/14620_2023_15_30_65471_Order_04-Nov-2025.pdf#page=6',page:6,
  text:'The Supreme Court directed Claims Tribunals and High Courts, during the pendency of the batch, not to dismiss claims as time-barred under section 166(3). This was an interim direction, not a final ruling on the validity of the provision. Its later status and interaction with the 2026 amendment must be checked before drawing a conclusion about a live claim.'},
 {id:'pushpabai',type:'case',court:'Supreme Court of India',date:'1977-03-25',title:'Pushpabai Purshottam Udeshi v. Ranjit Ginning & Pressing Co. · (1977) 2 SCC 745',
  topics:['passenger','occupant','tree','crash','res ipsa','negligence','driver','pushpabai'],url:'https://api.sci.gov.in/judgment/judis/5316.pdf#page=7',page:7,
  text:'The company manager drove a car that struck a tree, killing a passenger. The Supreme Court considered the physical circumstances of the crash and the inference of negligence by res ipsa loquitur. The test calls for evidence of management or control and an accident that ordinarily would not occur with proper care. A tree collision alone does not decide every case. The insurance issue was decided under the Motor Vehicles Act, 1939.'},
 {id:'pushpabai-owner',type:'case',court:'Supreme Court of India',date:'1977-03-25',title:'Pushpabai · Owner’s vicarious liability, (1977) 2 SCC 745',
  topics:['passenger','occupant','owner','driver','vicarious','employee','pushpabai','husband'],url:'https://api.sci.gov.in/judgment/judis/5316.pdf#page=10',page:10,
  text:'The Court examined vicarious liability where a driver acts in the course of employment or with the owner’s consent for the owner’s business or purposes. The company manager in this case was acting in the course of employment. The driver’s relationship to the owner and authority for the journey matter when applying this decision.'},
 {id:'balakrishnan',type:'case',court:'Supreme Court of India',date:'2012-11-20',title:'National Insurance Co. Ltd. v. Balakrishnan · (2013) 1 SCC 731',
  topics:['passenger','occupant','insurance','insurer','package policy','comprehensive','act only','third party','balakrishnan','wife'],url:'https://api.sci.gov.in/jonew/judis/39732.pdf#page=23',page:23,
  text:'Paragraphs 21–22 distinguish statutory Act-only insurance from a comprehensive/package policy covering occupants of a private car. The Court remitted the case for the Tribunal to examine the full policy and decide whether it really provided package coverage. The label on the policy alone did not decide contractual liability.'},
 {id:'passi',type:'case',court:'High Court of Sikkim',date:'2024-05-14',title:'Passi Lamu Sherpa v. Branch Manager, New India Assurance · 2024:SHC:41',
  topics:['passenger','occupant','wife','husband','spouse','marri','family','third party','passi lamu'],url:'https://hcs.gov.in/hcs/hg_orders/201300000072023_8.pdf#page=5',page:5,
  text:'A wife was riding in a private vehicle owned and driven by her husband; both died. The Sikkim High Court treated her as a third party on the facts and insurance contract it examined. The decision is persuasive outside Sikkim and must be read with later Supreme Court authority on what an Act-only policy is required to cover. The facts differed from a case involving an injured spouse and a separate driver.'},
 {id:'sukumarbai',type:'case',court:'Supreme Court of India',date:'2026-11-25',title:'Sukumarbai v. United India Insurance Co. Ltd. · 2026 INSC 1272',
  topics:['passenger','occupant','act only','insurance','insurer','third party','gratuitous','policy','pay and recover','sukumarbai','spouse'],url:'https://api.sci.gov.in/supremecourt/2019/42353/42353_2019_2_1502_76385_Judgement_25-Nov-2026.pdf#page=18',page:18,
  text:'On an appeal from the Bombay High Court at Aurangabad, the Supreme Court held that a passenger’s status as a stranger to the insurance contract does not itself establish compulsory cover under section 147. Act-only insurance does not automatically cover a gratuitous private-car occupant; wider policy cover can change the result. This concerns who indemnifies a covered or uncovered risk, separate from an otherwise enforceable compensation claim against the liable person.'},
 {id:'sarla',type:'case',court:'Supreme Court of India',date:'2025-11-06',title:'Sarla Verma · (2009) 6 SCC 121 (quoted in a 2025 Supreme Court judgment)',
  topics:['multiplier','dependency','income','future prospects','sarla','personal expenses','quantum'],url:'https://api.sci.gov.in/supremecourt/2025/8307/8307_2025_12_1501_65419_Judgement_06-Nov-2025.pdf#page=9',page:9,
  text:'The later Supreme Court judgment quotes Sarla Verma on the structured multiplier method in section 166 claims. The multiplier is selected from the standard table, not from an estimate of the deceased’s remaining service years. The linked page is a later judgment quoting Sarla Verma, not the original judgment.'},
 {id:'pranay',type:'case',court:'Supreme Court of India',date:'2025-05-13',title:'Pranay Sethi · (2017) 16 SCC 680 (discussed in a 2025 Supreme Court judgment)',
  topics:['multiplier','dependency','future prospects','income','pranay','personal expenses','quantum','salary','self employed'],url:'https://api.sci.gov.in/supremecourt/2020/28339/28339_2020_3_1503_61757_Judgement_13-May-2025.pdf#page=10',page:10,
  text:'The linked later Supreme Court judgment explains that just compensation calculations need the deceased’s age, income, loss of earnings and the correct multiplier. It discusses Pranay Sethi’s future-prospects addition, including the rule for a permanent employee below 40. That example must not be applied to an unknown age or employment category.'},
 {id:'pappu',type:'case',court:'Supreme Court of India',date:'2020-09-17',title:'Pappu Deo Yadav v. Naresh Kumar · 2020 INSC 553',
  topics:['permanent disability','functional disability','earning capacity','medical expenses','loss of amenities','injury damages','pappu'],url:'https://api.sci.gov.in/supremecourt/2019/6517/6517_2019_35_1501_23964_Judgement_17-Sep-2020.pdf#page=5',page:5,
  text:'Permanent-injury compensation can include treatment, lost earning capacity and loss of amenities. The court must consider the injury’s actual effect on the claimant’s earnings and daily life, rather than applying a mechanical reduction to the medical disability figure.'}
];

function normalized(text){return text.toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();}

export function findAuthorities(question,year,bench){
 let query=` ${normalized(question)} `;
 if(/\b(?:car|vehicle|jeep)\b/.test(query)&&/\b(?:sitting|riding|seated|travell?ing)\b/.test(query)) query+='passenger occupant ';
 const sectionNumbers=new Set([...question.matchAll(/(?:\bsections?\s*|\bs\.\s*|§\s*)(\d{1,3})(?!\w)/gi)].map(match=>Number(match[1])));
 return authorities.filter(item=>item.type==='act'||(!bench&&(!year||item.date.startsWith(`${year}-`)))).map(item=>{
  const sectionScore=(item.sections||[]).reduce((score,section)=>score+(sectionNumbers.has(section)?7:0),0);
  const topicScore=item.topics.reduce((score,topic)=>{
   const prefix=['injur','marri'].includes(topic);
   return score+(query.includes(` ${topic}${prefix?'':' '}`)?(topic.includes(' ')?3:1):0);
  },0);
  return {item,score:sectionScore+topicScore};
 }).filter(entry=>entry.score>0).sort((a,b)=>b.score-a.score).slice(0,12).map(({item})=>({...item,kind:'summary'}));
}
