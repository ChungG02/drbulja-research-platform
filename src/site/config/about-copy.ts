import type { SiteLocale } from "./locale";

export interface AboutPageCopy {
  profileAria: string;
  profileKicker: string;
  contentMarkers: {
    profile: string;
    experience: string;
    education: string;
  };
  timelineLabel: string;
  experienceKicker: string;
  experienceTitle: string;
  experienceAccent: string;
  educationKicker: string;
  educationTitle: string;
  educationAccent: string;
  educationDescription: string;
  impactTitle: string;
  highlightsAria: string;
  sourceNote: string;
  journalKicker: string;
  journalTitle: string;
  exploreAria: string;
  researchLabel: string;
  patentsLabel: string;
  contactLabel: string;
  metrics: {
    years: string;
    patents: string;
    publications: string;
  };
}

const COPY: Record<Exclude<SiteLocale, "vi">, AboutPageCopy> = {
  en: {
    profileAria: "Profile and biography",
    profileKicker: "01 / Professional profile",
    contentMarkers: {
      profile: "PROFESSIONAL PROFILE",
      experience: "PROFESSIONAL EXPERIENCE",
      education: "EDUCATION",
    },
    timelineLabel: "Explore the career timeline",
    experienceKicker: "02 / Professional experience",
    experienceTitle: "A chronology of",
    experienceAccent: "scientific work.",
    educationKicker: "03 / Academic foundation",
    educationTitle: "Built on",
    educationAccent: "fundamental research.",
    educationDescription: "The academic foundation recorded in the published profile.",
    impactTitle: "Research translated into engineering impact.",
    highlightsAria: "Professional profile highlights",
    sourceNote: "Figures are taken from the published Dr Bulja professional profile.",
    journalKicker: "02 / Explore the journal",
    journalTitle: "Behind every published title is a research journey.",
    exploreAria: "Explore the website",
    researchLabel: "Researches",
    patentsLabel: "Patents",
    contactLabel: "Direct contact",
    metrics: {
      years: "Years in wireless research",
      patents: "Filed patents",
      publications: "Peer-reviewed publications and conference papers",
    },
  },
  fr: {
    profileAria: "Profil et biographie",
    profileKicker: "01 / Profil professionnel",
    contentMarkers: {
      profile: "PROFIL PROFESSIONNEL",
      experience: "EXPÉRIENCE PROFESSIONNELLE",
      education: "FORMATION",
    },
    timelineLabel: "Explorer la chronologie de carrière",
    experienceKicker: "02 / Expérience professionnelle",
    experienceTitle: "Une chronologie du",
    experienceAccent: "parcours scientifique.",
    educationKicker: "03 / Formation académique",
    educationTitle: "Fondé sur la",
    educationAccent: "recherche fondamentale.",
    educationDescription: "Le parcours académique consigné dans le profil publié.",
    impactTitle: "De la recherche à un impact concret en ingénierie.",
    highlightsAria: "Points forts du profil professionnel",
    sourceNote: "Les chiffres proviennent du profil professionnel publié du Dr Bulja.",
    journalKicker: "02 / Explorer le journal",
    journalTitle: "Derrière chaque publication se trouve un parcours de recherche.",
    exploreAria: "Explorer le site",
    researchLabel: "Recherches",
    patentsLabel: "Brevets",
    contactLabel: "Contact direct",
    metrics: {
      years: "Années de recherche en technologies sans fil",
      patents: "Brevets déposés",
      publications: "Publications évaluées par les pairs et communications",
    },
  },
  de: {
    profileAria: "Profil und Biografie",
    profileKicker: "01 / Berufliches Profil",
    contentMarkers: {
      profile: "BERUFLICHES PROFIL",
      experience: "BERUFSERFAHRUNG",
      education: "AUSBILDUNG",
    },
    timelineLabel: "Karriereverlauf entdecken",
    experienceKicker: "02 / Berufserfahrung",
    experienceTitle: "Eine Chronologie",
    experienceAccent: "wissenschaftlicher Arbeit.",
    educationKicker: "03 / Akademische Grundlage",
    educationTitle: "Aufgebaut auf",
    educationAccent: "Grundlagenforschung.",
    educationDescription: "Der im veröffentlichten Profil dokumentierte akademische Werdegang.",
    impactTitle: "Forschung mit konkreter Wirkung in der Technik.",
    highlightsAria: "Höhepunkte des beruflichen Profils",
    sourceNote: "Die Zahlen stammen aus dem veröffentlichten Berufsprofil von Dr. Bulja.",
    journalKicker: "02 / Journal entdecken",
    journalTitle: "Hinter jeder Veröffentlichung steht eine Forschungsreise.",
    exploreAria: "Website erkunden",
    researchLabel: "Forschung",
    patentsLabel: "Patente",
    contactLabel: "Direkter Kontakt",
    metrics: {
      years: "Jahre Forschung im Bereich Funktechnologien",
      patents: "Eingereichte Patente",
      publications: "Begutachtete Publikationen und Konferenzbeiträge",
    },
  },
  es: {
    profileAria: "Perfil y biografía",
    profileKicker: "01 / Perfil profesional",
    contentMarkers: {
      profile: "PERFIL PROFESIONAL",
      experience: "EXPERIENCIA PROFESIONAL",
      education: "FORMACIÓN",
    },
    timelineLabel: "Explorar la trayectoria profesional",
    experienceKicker: "02 / Experiencia profesional",
    experienceTitle: "Una cronología del",
    experienceAccent: "trabajo científico.",
    educationKicker: "03 / Formación académica",
    educationTitle: "Construido sobre",
    educationAccent: "investigación fundamental.",
    educationDescription: "La formación académica recogida en el perfil publicado.",
    impactTitle: "Investigación convertida en impacto para la ingeniería.",
    highlightsAria: "Aspectos destacados del perfil profesional",
    sourceNote: "Las cifras proceden del perfil profesional publicado del Dr. Bulja.",
    journalKicker: "02 / Explorar el diario",
    journalTitle: "Detrás de cada publicación hay un recorrido de investigación.",
    exploreAria: "Explorar el sitio web",
    researchLabel: "Investigaciones",
    patentsLabel: "Patentes",
    contactLabel: "Contacto directo",
    metrics: {
      years: "Años de investigación en tecnologías inalámbricas",
      patents: "Patentes presentadas",
      publications: "Publicaciones revisadas por pares y ponencias",
    },
  },
  ja: {
    profileAria: "プロフィールと経歴",
    profileKicker: "01 / 職務プロフィール",
    contentMarkers: {
      profile: "職務プロフィール",
      experience: "職務経歴",
      education: "学歴",
    },
    timelineLabel: "職歴のタイムラインを見る",
    experienceKicker: "02 / 職務経歴",
    experienceTitle: "科学研究の",
    experienceAccent: "歩み。",
    educationKicker: "03 / 学術的基盤",
    educationTitle: "基礎研究に",
    educationAccent: "根ざした歩み。",
    educationDescription: "公開プロフィールに記録された学術的基盤です。",
    impactTitle: "研究を工学の成果へ。",
    highlightsAria: "職務プロフィールの主な実績",
    sourceNote: "数値は公開されているブルジャ博士の職務プロフィールに基づきます。",
    journalKicker: "02 / 記事を見る",
    journalTitle: "すべての発表の背後に、研究の歩みがあります。",
    exploreAria: "ウェブサイトを見る",
    researchLabel: "研究",
    patentsLabel: "特許",
    contactLabel: "お問い合わせ",
    metrics: {
      years: "無線技術研究の年数",
      patents: "出願特許",
      publications: "査読付き論文・学会発表",
    },
  },
  ko: {
    profileAria: "프로필 및 약력",
    profileKicker: "01 / 전문 경력 소개",
    contentMarkers: {
      profile: "전문 경력 소개",
      experience: "전문 경력",
      education: "학력",
    },
    timelineLabel: "경력 타임라인 살펴보기",
    experienceKicker: "02 / 전문 경력",
    experienceTitle: "과학 연구의",
    experienceAccent: "연대기.",
    educationKicker: "03 / 학문적 기반",
    educationTitle: "기초 연구에",
    educationAccent: "뿌리를 둔 여정.",
    educationDescription: "공개 프로필에 기록된 학문적 기반입니다.",
    impactTitle: "연구를 공학적 성과로 연결합니다.",
    highlightsAria: "전문 경력 주요 성과",
    sourceNote: "수치는 공개된 불랴 박사의 전문 경력 자료를 기준으로 합니다.",
    journalKicker: "02 / 연구 기록 살펴보기",
    journalTitle: "모든 출판물 뒤에는 연구의 여정이 있습니다.",
    exploreAria: "웹사이트 살펴보기",
    researchLabel: "연구",
    patentsLabel: "특허",
    contactLabel: "직접 문의",
    metrics: {
      years: "무선 기술 연구 경력",
      patents: "출원 특허",
      publications: "동료 심사 논문 및 학술대회 발표",
    },
  },
  zh: {
    profileAria: "个人简介与履历",
    profileKicker: "01 / 职业概况",
    contentMarkers: {
      profile: "职业概况",
      experience: "工作经历",
      education: "教育经历",
    },
    timelineLabel: "探索职业时间线",
    experienceKicker: "02 / 工作经历",
    experienceTitle: "科学工作的",
    experienceAccent: "时间脉络。",
    educationKicker: "03 / 学术基础",
    educationTitle: "建立在",
    educationAccent: "基础研究之上。",
    educationDescription: "已发布个人简介中记录的学术基础。",
    impactTitle: "将研究转化为工程影响力。",
    highlightsAria: "职业履历亮点",
    sourceNote: "数据取自 Bulja 博士已发布的职业简介。",
    journalKicker: "02 / 探索研究文章",
    journalTitle: "每一篇成果背后，都是一段研究历程。",
    exploreAria: "浏览网站",
    researchLabel: "研究",
    patentsLabel: "专利",
    contactLabel: "直接联系",
    metrics: {
      years: "无线技术研究年限",
      patents: "已提交专利",
      publications: "同行评审论文与会议论文",
    },
  },
};

export function aboutPageCopyFor(locale: SiteLocale): AboutPageCopy {
  return locale === "vi" ? COPY.en : COPY[locale];
}
