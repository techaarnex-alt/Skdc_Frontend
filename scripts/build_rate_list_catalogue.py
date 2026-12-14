"""Build a review-gated catalogue import from the supplied rate-list PDF.

The generated JSON deliberately keeps clinical defaults in ``needs_review`` status.
Reference intervals must be verified by the reporting laboratory against its analyser,
reagent, method, and validated local population before the entries are activated.
"""

from __future__ import annotations

import argparse
import json
import re
from collections import Counter
from pathlib import Path

from pypdf import PdfReader


DEFAULT_PDF = Path(r"C:\Users\SHIVAM YADAV\Desktop\Aradhya diagnosis\RATE LIST.pdf")
DEFAULT_OUTPUT = Path("output/rate-list-catalogue.json")

# Broad adult defaults for initial catalogue configuration. They are deliberately
# conservative and not used for tests whose interpretation is method- or
# clinical-context-specific. See the generated sources and review warning.
ANALYTES = {
    "albumin": ("Albumin", "g/dL", "3.5-5.0"),
    "alkaline phosphatase": ("Alkaline phosphatase", "U/L", "Male: 40-129; Female: 35-104"),
    "amylase": ("Amylase", "U/L", "30-110"),
    "bilirubin direct": ("Direct bilirubin", "mg/dL", "0.0-0.3"),
    "bilirubin indirect": ("Indirect bilirubin", "mg/dL", "0.2-0.8"),
    "bilirubin total": ("Total bilirubin", "mg/dL", "0.0-1.2"),
    "bun": ("Blood urea nitrogen", "mg/dL", "7-20"),
    "calcium": ("Total calcium", "mg/dL", "8.6-10.2"),
    "chloride": ("Chloride", "mmol/L", "98-107"),
    "cholesterol": ("Total cholesterol", "mg/dL", "<200"),
    "creatinine": ("Creatinine", "mg/dL", "Male: 0.74-1.35; Female: 0.59-1.04"),
    "egfr": ("Estimated GFR", "mL/min/1.73 m2", ">=90"),
    "ferritin": ("Ferritin", "ng/mL", "Male: 24-336; Female: 11-307"),
    "folic acid": ("Folate", "ng/mL", "3.1-20.5"),
    "ggt": ("Gamma-glutamyl transferase", "U/L", "Male: 8-61; Female: 5-36"),
    "globulin": ("Globulin", "g/dL", "2.0-3.5"),
    "glucose fasting": ("Fasting plasma glucose", "mg/dL", "70-99"),
    "glucose postprandial": ("Postprandial plasma glucose", "mg/dL", "<140"),
    "glucose random": ("Random plasma glucose", "mg/dL", "70-140"),
    "hba1c": ("HbA1c", "%", "<5.7"),
    "hdl": ("HDL cholesterol", "mg/dL", "Male: >=40; Female: >=50"),
    "iron": ("Serum iron", "ug/dL", "Male: 65-176; Female: 50-170"),
    "ldh": ("Lactate dehydrogenase", "U/L", "140-280"),
    "ldl": ("LDL cholesterol", "mg/dL", "<100"),
    "lipase": ("Lipase", "U/L", "13-60"),
    "magnesium": ("Magnesium", "mg/dL", "1.7-2.2"),
    "phosphorus": ("Phosphorus", "mg/dL", "2.5-4.5"),
    "potassium": ("Potassium", "mmol/L", "3.6-5.2"),
    "sodium": ("Sodium", "mmol/L", "135-145"),
    "total protein": ("Total protein", "g/dL", "6.3-7.9"),
    "triglycerides": ("Triglycerides", "mg/dL", "<150"),
    "urea": ("Urea", "mg/dL", "15-40"),
    "uric acid": ("Uric acid", "mg/dL", "Male: 3.4-7.0; Female: 2.4-6.0"),
    "vitamin b12": ("Vitamin B12", "pg/mL", "200-900"),
    "vitamin d": ("25-OH vitamin D", "ng/mL", "30-100"),
    "tsh": ("TSH", "mIU/L", "0.4-4.0"),
    "free t3": ("Free T3", "pg/mL", "2.0-4.4"),
    "free t4": ("Free T4", "ng/dL", "0.8-1.8"),
    "t3": ("Total T3", "ng/dL", "80-200"),
    "t4": ("Total T4", "ug/dL", "5.0-12.0"),
    "psa": ("PSA", "ng/mL", "<4.0"),
    "crp": ("C-reactive protein", "mg/L", "<10"),
    "aptt": ("aPTT", "seconds", "25-35"),
    "pt": ("Prothrombin time", "seconds", "11-13.5"),
    "inr": ("INR", "ratio", "0.8-1.2"),
    "fibrinogen": ("Fibrinogen", "mg/dL", "200-400"),
    "cortisol": ("Serum cortisol", "ug/dL", "AM: 5-25; PM: 3-12"),
    "prolactin": ("Prolactin", "ng/mL", "Male: 4-15; Female (non-pregnant): 4-23"),
    "testosterone": ("Total testosterone", "ng/dL", "Male: 300-1000; Female: 15-70"),
    "pth": ("Intact parathyroid hormone", "pg/mL", "15-65"),
    "homocysteine": ("Homocysteine", "umol/L", "5-15"),
    "hemoglobin": ("Haemoglobin", "g/dL", "Male: 13-18; Female: 12-16"),
    "rbc": ("RBC count", "million/uL", "Male: 4.6-6.2; Female: 4.2-5.4"),
    "tlc": ("Total leukocyte count", "/uL", "4500-11000"),
    "platelet": ("Platelet count", "/uL", "150000-400000"),
    "pcv": ("Packed cell volume", "%", "Male: 40-55; Female: 36-48"),
    "mcv": ("MCV", "fL", "80-100"),
    "mch": ("MCH", "pg", "27-32"),
    "mchc": ("MCHC", "g/dL", "32-36"),
    "esr": ("ESR", "mm/hour", "Male: 0-15; Female: 0-20"),
    "reticulocyte": ("Reticulocyte count", "%", "0.5-2.5"),
    "aec": ("Absolute eosinophil count", "/uL", "50-500"),
}

CBC_PARAMETERS = [
    ("Haemoglobin", "g/dL", "Male: 13-18; Female: 12-16"),
    ("Total leukocyte count", "/uL", "4500-11000"),
    ("Differential leukocyte count", "%", "Neutrophils: 40-70; Lymphocytes: 20-40; Eosinophils: 1-6; Monocytes: 2-10; Basophils: 0-1"),
    ("RBC count", "million/uL", "Male: 4.6-6.2; Female: 4.2-5.4"),
    ("Packed cell volume", "%", "Male: 40-55; Female: 36-48"),
    ("MCV", "fL", "80-100"),
    ("MCH", "pg", "27-32"),
    ("MCHC", "g/dL", "32-36"),
    ("Platelet count", "/uL", "150000-400000"),
]

PANELS = {
    "cbc": CBC_PARAMETERS,
    "lft": [
        ("Total bilirubin", "mg/dL", "0.0-1.2"), ("Direct bilirubin", "mg/dL", "0.0-0.3"),
        ("AST/SGOT", "U/L", "8-48"), ("ALT/SGPT", "U/L", "7-55"),
        ("Alkaline phosphatase", "U/L", "Male: 40-129; Female: 35-104"),
        ("Total protein", "g/dL", "6.3-7.9"), ("Albumin", "g/dL", "3.5-5.0"),
        ("Globulin", "g/dL", "2.0-3.5"), ("A/G ratio", "ratio", "1.0-2.5"),
    ],
    "kft": [
        ("Urea", "mg/dL", "15-40"), ("Creatinine", "mg/dL", "Male: 0.74-1.35; Female: 0.59-1.04"),
        ("Uric acid", "mg/dL", "Male: 3.4-7.0; Female: 2.4-6.0"), ("Sodium", "mmol/L", "135-145"),
        ("Potassium", "mmol/L", "3.6-5.2"), ("Chloride", "mmol/L", "98-107"),
    ],
    "lipid": [
        ("Total cholesterol", "mg/dL", "<200"), ("Triglycerides", "mg/dL", "<150"),
        ("HDL cholesterol", "mg/dL", "Male: >=40; Female: >=50"), ("LDL cholesterol", "mg/dL", "<100"),
        ("VLDL cholesterol", "mg/dL", "5-40"),
    ],
    "iron studies": [
        ("Serum iron", "ug/dL", "Male: 65-176; Female: 50-170"), ("TIBC", "ug/dL", "250-450"),
        ("Transferrin saturation", "%", "20-50"), ("Ferritin", "ng/mL", "Male: 24-336; Female: 11-307"),
    ],
    "t3t4tsh": [("Total T3", "ng/dL", "80-200"), ("Total T4", "ug/dL", "5.0-12.0"), ("TSH", "mIU/L", "0.4-4.0")],
    "ft3 ft4 tsh": [("Free T3", "pg/mL", "2.0-4.4"), ("Free T4", "ng/dL", "0.8-1.8"), ("TSH", "mIU/L", "0.4-4.0")],
    "semen examination": [
        ("Volume", "mL", ">=1.4"), ("pH", "", "7.2-8.0"), ("Sperm concentration", "million/mL", ">=16"),
        ("Total motility", "%", ">=42"), ("Progressive motility", "%", ">=30"), ("Normal morphology", "%", ">=4"),
    ],
    "urine r/m": [
        ("Colour", "", "Pale yellow to amber"), ("Appearance", "", "Clear"), ("Specific gravity", "", "1.005-1.030"),
        ("pH", "", "4.5-8.0"), ("Protein", "", "Negative"), ("Glucose", "", "Negative"),
        ("Ketones", "", "Negative"), ("RBC", "/HPF", "0-2"), ("WBC", "/HPF", "0-5"),
    ],
    "stool r/m": [
        ("Colour", "", "Brown"), ("Consistency", "", "Formed"), ("Occult blood", "", "Negative"),
        ("Ova/cysts", "", "Not seen"), ("RBC", "/HPF", "0-2"), ("Pus cells", "/HPF", "0-5"),
    ],
}

QUALITATIVE = re.compile(r"\b(afb|culture|c/s|gram stain|fungus|fungal|malignant|hiv|hbsag|hbeag|hcv|hcv|hbv|hepatitis|h pylori|h\. pylori|dengue|typhoid|widal|vdrl|tpha|tuberculosis|tb pcr|tb gold|malaria|mp \(|filaria|leptospira|chikung|cmv|torch|anti |antibod|ana|hLA|coombs|ra factor|aso|occult|pregnancy|bile salt|bile pigment|ketone|sugar|albumin and sugar)\b", re.I)
PROCEDURE = re.compile(r"\b(collection charge\d*|duplicate report|ecg|endoscopy|fnac|pap smear|biopsy|health checkup|pre surgical|ppd|blood grouping|abo/rh|bt\b|ct\b|gravindex)\b", re.I)
ADMIN = re.compile(r"\b(collection charge\d*|duplicate report)\b", re.I)


def category_for(serial: int) -> str:
    for end, name in [
        (1, "Anaemia Profile"), (70, "Biochemistry"), (75, "Administrative"), (86, "Microbiology"),
        (90, "Cytology"), (91, "Administrative"), (94, "Diagnostics"), (133, "Fluid Examination"),
        (186, "Haematology"), (189, "Histopathology"), (263, "Hormones & Tumour Markers"),
        (306, "Immunology & Serology"), (314, "Packages"), (315, "PPD"), (316, "Semen Examination"),
        (324, "Stool Examination"), (361, "Urine Examination"),
    ]:
        if serial <= end:
            return name
    return "Others"


def slug(value: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", value.lower()).strip("-")


def norm(value: str) -> str:
    return re.sub(r"[^a-z0-9]+", " ", value.lower()).strip()


def parameter(name: str, unit: str, reference: str, input_type="numeric", alertable=True):
    return {"name": name, "unit": unit, "referenceRange": reference, "inputType": input_type, "alertable": alertable}


def find_default(name: str):
    key = norm(name)
    aliases = {
        "fbs": "glucose fasting", "blood sugar pp": "glucose postprandial", "blood sugarpp 2hours": "glucose postprandial",
        "rbs": "glucose random", "sgot": "ast", "sgpt": "alt", "serum ldh": "ldh", "l d h": "ldh",
        "vit b12": "vitamin b12", "vit d3 level": "vitamin d", "para thyroid hormone": "pth",
        "hba1c": "hba1c", "hb": "hemoglobin", "platelet count": "platelet", "p c v": "pcv",
        "m c v": "mcv", "m c h": "mch", "m c h c": "mchc", "e s r westergren": "esr",
        "esr wintrobe": "esr", "total protien": "total protein", "total protiens a g ratio": "total protein",
    }
    key = aliases.get(key, key)
    for matcher, value in ANALYTES.items():
        if matcher in key:
            return parameter(*value)
    return None


def panel_for(name: str):
    key = norm(name)
    normalized_panels = {norm(panel_name): values for panel_name, values in PANELS.items()}
    normalized_panels["lipid profile"] = PANELS["lipid"]
    if key in normalized_panels:
        return [parameter(*item, input_type="qualitative" if not item[1] else "numeric") for item in normalized_panels[key]]
    if key in {"lft with t d i", "lft kft"}:
        data = PANELS["lft"][:]
        if key == "lft kft": data += PANELS["kft"]
        return [parameter(*item) for item in data]
    if key in {"blood sugar f pp", "f pp 2hours", "urine for sugar f pp", "urine for sugar f", "urine for sugar pp"}:
        data = [("Fasting glucose", "mg/dL", "70-99"), ("Postprandial glucose", "mg/dL", "<140")]
        return [parameter(*item) for item in data]
    if key in {"t3t4", "t4tsh", "ft3 ft4", "ft4 s tsh"}:
        mapping = {
            "t3t4": [("Total T3", "ng/dL", "80-200"), ("Total T4", "ug/dL", "5.0-12.0")],
            "t4tsh": [("Total T4", "ug/dL", "5.0-12.0"), ("TSH", "mIU/L", "0.4-4.0")],
            "ft3 ft4": [("Free T3", "pg/mL", "2.0-4.4"), ("Free T4", "ng/dL", "0.8-1.8")],
            "ft4 s tsh": [("Free T4", "ng/dL", "0.8-1.8"), ("TSH", "mIU/L", "0.4-4.0")],
        }
        return [parameter(*item) for item in mapping[key]]
    if "cbc" in key:
        return [parameter(*item) for item in CBC_PARAMETERS]
    code_parts = {"hb": ANALYTES["hemoglobin"], "tlc": ANALYTES["tlc"], "dlc": ("Differential leukocyte count", "%", "Neutrophils: 40-70; Lymphocytes: 20-40; Eosinophils: 1-6; Monocytes: 2-10; Basophils: 0-1"), "esr": ANALYTES["esr"], "plat": ANALYTES["platelet"], "gbp": ("Peripheral blood smear", "", "Morphology reported separately")}
    tokens = re.split(r"[,+/]", key)
    matched = [code_parts[t.strip()] for t in tokens if t.strip() in code_parts]
    if len(matched) > 1:
        return [parameter(*item, input_type="qualitative" if not item[1] else "numeric") for item in matched]
    return None


def details_for(name: str):
    panel = panel_for(name)
    if panel:
        return panel, "multi_parameter", True
    standard = find_default(name)
    if standard:
        return [standard], "single_parameter", True
    if PROCEDURE.search(name):
        return [parameter("Result / findings", "", "Not applicable - narrative report", "text", False)], "document", False
    if QUALITATIVE.search(name):
        return [parameter("Result", "", "Negative / Not detected", "qualitative", True)], "single_parameter", True
    return [parameter("Result", "", "Assay-specific reference interval - verify locally", "text", False)], "single_parameter", False


def parse(pdf: Path):
    lines = "\n".join(page.extract_text(extraction_mode="layout") or "" for page in PdfReader(str(pdf)).pages).splitlines()
    rows = []
    pattern = re.compile(r"^\s*(\d{1,3})\s+(.+?)\s+(\d+)\s*$")
    for line in lines:
        match = pattern.match(line)
        if not match:
            continue
        serial, name, price = match.groups()
        serial = int(serial)
        if not 1 <= serial <= 361:
            continue
        rows.append({"sourceSerial": serial, "name": re.sub(r"\s+", " ", name).strip(), "rate": int(price)})
    unique = {row["sourceSerial"]: row for row in rows}
    if len(unique) != 361:
        missing = sorted(set(range(1, 362)) - set(unique))
        raise ValueError(f"Expected 361 rows, parsed {len(unique)}. Missing: {missing}")
    return [unique[number] for number in range(1, 362)]


def build(rows):
    catalogue = []
    duplicates = Counter()
    for row in rows:
        name = row["name"]
        category = category_for(row["sourceSerial"])
        params, test_type, alertable = details_for(name)
        administrative = bool(ADMIN.search(name))
        record = {
            "sourceSerial": row["sourceSerial"], "code": f"ARL-{row['sourceSerial']:03d}", "name": name,
            "category": category, "rate": row["rate"], "testType": test_type,
            "parameters": params, "referenceRange": params[0]["referenceRange"], "unit": params[0]["unit"],
            "inputType": params[0]["inputType"], "alertable": alertable, "orderable": not administrative,
            "status": "needs_review", "clinicalReviewRequired": True,
        }
        duplicates[slug(name)] += 1
        catalogue.append(record)
    return catalogue, [item for item, amount in duplicates.items() if amount > 1]


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--pdf", type=Path, default=DEFAULT_PDF)
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT)
    args = parser.parse_args()
    rows = parse(args.pdf)
    catalogue, duplicates = build(rows)
    output = {
        "schemaVersion": 1,
        "source": {"file": str(args.pdf), "entries": len(rows), "currency": "INR"},
        "clinicalSafety": {
            "status": "needs_review",
            "warning": "Reference intervals are starting defaults only. Verify locally by analyser, reagent, method, age, sex, pregnancy status, and accredited laboratory validation before activation.",
            "sources": [
                "MedlinePlus: How to Understand Your Lab Results (reference intervals vary by laboratory and method)",
                "Mayo Clinic Laboratories Test Catalog (method-specific reference values)",
            ],
        },
        "sourceEntries": rows,
        "catalogue": catalogue,
        "duplicateNameKeys": duplicates,
        "summary": {
            "entries": len(catalogue), "administrativeNonOrderable": sum(not x["orderable"] for x in catalogue),
            "requiresClinicalReview": len(catalogue),
        },
    }
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(output, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"Wrote {len(catalogue)} catalogue records to {args.output}")


if __name__ == "__main__":
    main()
