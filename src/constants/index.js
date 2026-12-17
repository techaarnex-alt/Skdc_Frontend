export const STORAGE_KEY = 'skdc-pathology-workflow-v1';
export const CATALOGUE_VERSION = 2;


export const TEST_SAMPLE_TYPES = [
  'Ascitic Fluid',
  'Blood',
  'Breath',
  'Citrated Plasma',
  'CSF',
  'FNAC Aspirate',
  'Gastric Biopsy',
  'Milk',
  'Plasma',
  'Semen',
  'Serum',
  'Serum (Fasting, 8–12 hours)',
  'Serum (Non-fasting / any time of day)',
  'Skin Scraping',
  'Sputum',
  'Stool',
  'Tissue Biopsy',
  'Urine',
  'Uterine Tissue',
];

export const SAMPLE_TYPES = [
  'Blood',
  'Body Fluid',
  'Bone Marrow',
  'Cytology',
  'Other Specimens',
  'Pus / Discharge',
  'Semen',
  'Skin / Hair / Nail',
  'Sputum',
  'Stool',
  'Swab',
  'Tissue / Biopsy',
  'Urine',
];

export const DEFAULT_USER = {
  id: '6afea8aca66c8e089c37e22f',
  name: 'Super Administrator',
  username: 'admin',
  email: 'admin@skdc.in',
  role: 'administrator',
  laboratory: {
    _id: '6afea89e3c0b9ae4477e9de8',
    name: 'Shree Krishna Diagnostic Center (SKDC)',
    code: 'SKDC',
    address: 'Shop No. 7, 8, BP Square, Kalyanipuram, Haibat Mau Mawaiya, Near SGPGI, Raebareli Road, Lucknow - 226014',
    phones: ['7380529916', '8188826799'],
    email: 'shreekrishnadiagnostic1feb2024@gmail.com',
    medicalCertificate: '',
    authorisedSignatory: 'Dr. Iqra Sheikh, M.B.B.S., M.D. (Path)',
    registrationDetails: '',
    letterheadAssetUrl: '/skdc-report-letterhead.jpg',
    watermarkAssetUrl: '/skdc-report-watermark.jpg',
    timezone: 'Asia/Kolkata',
    isActive: true,
    createdAt: '2026-11-19T07:43:26.411Z',
    updatedAt: '2026-11-19T07:43:26.411Z',
    __v: 0,
  },
};

export const DEFAULT_DOCTORS = [];
export const TESTS = [];
export const TEST_GROUPS = [];

export const GROUP_CATEGORIES = {
  cbc: 'Haematology',
  diabetes: 'Biochemistry',
  lft: 'Biochemistry',
  rft: 'Biochemistry',
  lipid: 'Biochemistry',
  thyroid: 'Hormones',
  coagulation: 'Haematology',
  urine: 'Clinical Pathology',
  stool: 'Clinical Pathology',
  iron: 'Biochemistry',
  dengue: 'Serology',
  widal: 'Serology',
};

export const DEFAULT_LAB_PROFILE = {
  name: 'Shree Krishna Diagnostic Center (SKDC)',
  tagline: 'Pathology & Diagnostic Centre',
  address: 'Shop No. 7, 8, BP Square, Kalyanipuram, Haibat Mau Mawaiya, Near SGPGI, Raebareli Road, Lucknow - 226014',
  phones: ['7380529916', '8188826799'],
  email: 'shreekrishnadiagnostic1feb2024@gmail.com',
  certificateNumber: '',
  registrationAuthority: '',
  signatory: {
    name: 'Dr. Iqra Sheikh',
    degrees: 'M.B.B.S., M.D. (Path)',
    designation: 'Consultant Pathologist',
  },
  authorisedSignatory: 'Dr. Iqra Sheikh, M.B.B.S., M.D. (Path)',
};
