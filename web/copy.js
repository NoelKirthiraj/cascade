// All user-facing words live here so they can be reviewed in one place.
// Style rules (CLAUDE.md): no em dashes, no Oxford commas, US spelling,
// explain every technical term on first use, plain-English verdict first.
// Never use diagnostic, dosing or treatment framing.

export const NOTICE =
  "Education and research model. Not a medical tool. It cannot diagnose anyone, " +
  "predict bleeding or guide treatment.";

export const PRESETS = [
  {
    id: "healthy",
    label: "Healthy blood",
    factor: "XI",
    level: 100,
    route: "contact",
    blurb: "All clotting proteins at normal levels. This is the baseline the other experiments are compared to.",
  },
  {
    id: "mild",
    label: "Mild FXI deficiency",
    factor: "XI",
    level: 50,
    route: "contact",
    blurb: "Half the normal amount of FXI. The lab measured this level too, so you can compare the model with real data.",
  },
  {
    id: "severe",
    label: "Severe FXI deficiency",
    factor: "XI",
    level: 5,
    route: "contact",
    blurb: "Only 5% of the normal amount of FXI. The lab measured this level too.",
  },
  {
    id: "anti-xi",
    label: "On an anti-XI drug",
    factor: "XI",
    level: 10,
    route: "contact",
    blurb:
      "Some medicines being studied work by blocking FXI. Here that is copied very roughly by " +
      "lowering FXI to 10%. A real drug blocks FXI instead of removing it, and no lab data " +
      "exists for this case, so treat it as an illustration.",
    simplification: true,
  },
];

export const DEFAULT_PRESET = "severe";

export const FACTOR_NAMES = {
  XI: "FXI",
  XII: "FXII",
  VIII: "FVIII",
  IX: "FIX",
  X: "FX",
  V: "FV",
  II: "FII (prothrombin)",
};

export const ROUTES = {
  contact: {
    label: "Contact route",
    short: "contact",
    help: "Clotting is started by a test surface that switches on FXII. This is how the lab test for FXI works.",
  },
  injury: {
    label: "Injury route",
    short: "injury",
    help: "Clotting is started by tissue factor, a protein exposed when a blood vessel is damaged. This model leaves out FXI and FXII, so it can only change FVIII, FIX, FX, FV and FII.",
  },
};

// Shown when switching to a route whose model does not include the chosen factor.
export const ROUTE_SWITCH_NOTE = (from, routeLabel, to) =>
  `The ${routeLabel.toLowerCase()} model does not include ${from}, so the factor was switched to ${to}. ` +
  `In real blood, thrombin can switch on ${from} after an injury too. This model, published in 2004, leaves that step out.`;

// Glossary. Keys are referenced in the HTML as data-term="key".
export const GLOSSARY = {
  thrombin:
    "The enzyme that turns the protein fibrinogen into fibrin, the mesh that holds a clot together. Making thrombin is the last big step of clotting, so it is what this model tracks.",
  factor:
    "Clotting factors are proteins in blood plasma that switch each other on in a chain, like dominoes. They are named with Roman numerals, such as FXI (factor eleven).",
  fxi:
    "Factor XI (eleven). It helps amplify clotting on the contact route. People with low FXI usually clot more slowly in this lab test. FXI is the main focus of this project.",
  fxii:
    "Factor XII (twelve). The first domino on the contact route. The test surface switches it on.",
  fviii:
    "Factor VIII (eight). A helper protein that makes FIX much better at its job. Low FVIII is the cause of hemophilia A.",
  deficiency:
    "Having less of a clotting factor than normal. Here it is shown as a percent of the normal amount: 100% is normal and 0% means none.",
  plasma:
    "The liquid part of blood, without the cells. The lab experiments used plasma with almost no platelets.",
  contact:
    "One way to start clotting in a test tube. A surface switches on FXII, which switches on FXI and so on down the chain.",
  injury:
    "One way to start clotting. Tissue factor, a protein exposed by damaged vessels, switches on FVII and the chain from there.",
  peak:
    "The highest amount of thrombin reached during the experiment, in nanomolar.",
  ttp:
    "Time to peak: how long it takes to reach the highest amount of thrombin.",
  etp:
    "Total thrombin over the whole 60 minute experiment: the area under the curve. Scientists call it the endogenous thrombin potential (ETP).",
  lag:
    "Start time: how long until thrombin first reaches 10 nanomolar, a sign that clotting has really begun.",
  nM:
    "Nanomolar, a unit of concentration. One nanomolar is one billionth of a mole per liter. Normal blood makes a few hundred nanomolar of thrombin at the peak in this test.",
  model:
    "A set of equations, one per protein, that describes how fast each reaction happens. Solving them shows how amounts change over time. This one is rebuilt from a 2023 scientific paper.",
  original:
    "The model as first published by other scientists (Chatterjee 2010 for the contact route, Butenas 2004 for the injury route). The 2023 paper found specific ways it disagrees with lab data.",
  corrected:
    "The model after the fixes proposed in the 2023 paper by Ranc and colleagues. It matches the lab data better.",
  lab:
    "Real measurements from a thrombin generation test, where plasma is clotted in a tube and thrombin is measured every 20 seconds.",
  immunodepleted:
    "Plasma where one clotting factor has been removed using antibodies. Removal is never perfect: lab plasma labeled 0% still has a trace, below 1%.",
};

export const SECTIONS = {
  presetsTitle: "Pick an experiment",
  presetsIntro: "Each button sets up a deficiency, meaning less of one clotting factor than normal, and runs the model. Start with one, then try the slider.",
  controlsTitle: "Or set it yourself",
  curveTitle: "Thrombin over time",
  doseTitle: "How much the factor matters",
  measuresTitle: "The numbers",
  tableSummary: "Show this chart as a table",
};

export const ABOUT = [
  "This page runs a computer model of blood clotting in a test tube. It is rebuilt from a 2023 study by Ranc and colleagues in the journal PLOS ONE, which tested two published clotting models against lab measurements and proposed fixes.",
  "The model tracks dozens of proteins at once. Every reaction and rate comes from the published paper, and the rebuilt model reproduces the authors' own simulations. All results were calculated ahead of time, so the page itself does no math.",
  "A model is a simplification. It has no blood flow, no vessel wall and no platelets. It describes plasma in a tube, not a person.",
];

export const LIMITS = [
  "Not a medical tool. It cannot say whether a person will bleed, and it must not be used to make decisions about anyone's health or treatment.",
  "At 0% FXI the lab plasma still made thrombin (about 56% of the normal peak) but the model makes none. Lab plasma labeled 0% still has a trace of the factor, below 1%, while the model's 0% has none at all.",
  "At 0% FXII the lab plasma made some thrombin (about 25% of the normal peak). The corrected model makes none.",
  "Very low FVIII (below 1%) on the contact route does not match the lab in either model.",
  "Only FXI, FXII and FVIII were checked against lab data. Results for the other factors come from the same equations but have not been checked.",
  "The model matches the lab best in relative terms (percent of healthy). Absolute amounts differ: the lab curves do not fall back to zero after the peak.",
];

export const SOURCE =
  "Ranc A, Bru S, Mendez S, Giansily-Blaizot M, Nicoud F, Mendez Rojano R. Critical evaluation of kinetic schemes for coagulation. PLOS ONE 2023;18(8):e0290531.";

// Display names for glossary keys, as they appear in the text.
export const TERM_NAMES = {
  thrombin: "Thrombin",
  factor: "Clotting factor",
  fxi: "FXI",
  fxii: "FXII",
  fviii: "FVIII",
  deficiency: "Deficiency",
  plasma: "Plasma",
  contact: "Contact route",
  injury: "Injury route",
  peak: "Peak thrombin",
  ttp: "Time to peak",
  etp: "Total thrombin (ETP)",
  lag: "Start time",
  nM: "nM",
  model: "Model",
  original: "Original model",
  corrected: "Corrected model",
  lab: "Lab measurements",
  immunodepleted: "Immunodepleted plasma",
};

// ---- The 3D cascade view
// Node labels for the active form of each factor.
export const NODE_NAMES = {
  XIIa: "FXII", XIa: "FXI", IXa: "FIX", VIIIa: "FVIII", Xa: "FX", Va: "FV", IIa: "Thrombin",
  "TF=VIIa": "TF and FVII",
};
// Which node shows the active form of each factor you can change.
export const FACTOR_NODE = { XII: "XIIa", XI: "XIa", IX: "IXa", VIII: "VIIIa", X: "Xa", V: "Va", II: "IIa" };

export const CASCADE_HELP =
  "Each glowing ball is one clotting factor in its active, switched-on form. Brighter means more of it. " +
  "Particles show the signal passing down the chain. Drag to turn the view and press play to run the experiment.";

export const CASCADE_FALLBACK =
  "The 3D view needs WebGL, which this browser does not offer. The list beside it shows the same numbers.";

// Short labels for the note chips above the main chart.
export const CAVEAT_LABELS = {
  gap: "Known gap",
  unchecked: "Not checked against lab data",
  simplified: "Simplified preset",
  labcurves: "About the lab curves",
};
