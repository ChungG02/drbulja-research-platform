import type { SiteLocale } from "./locale";

interface AcademicCopy {
  field: string;
  contact: string;
  explore: string;
  connect: string;
  profile: string;
  top: string;
  form: {
    aria: string;
    name: string;
    phone: string;
    email: string;
    message: string;
    consent: string;
    submit: string;
    sending: string;
    sent: string;
    failed: string;
  };
}

const EN: AcademicCopy = {
  field: "RF / Microwave / Wireless Research", contact: "Contact", explore: "Explore",
  connect: "Connect", profile: "Profile", top: "Top",
  form: { aria: "Contact form", name: "Name", phone: "Phone", email: "Email", message: "Message", consent: "I agree to receive email notifications", submit: "Submit", sending: "Sending your message…", sent: "Thank you. Your message has been sent.", failed: "Unable to send your message. Please try again." },
};

const ACADEMIC_COPY: Record<Exclude<SiteLocale, "vi">, AcademicCopy> = {
  en: EN,
  fr: { field: "Recherche en RF / micro-ondes / sans fil", contact: "Contact", explore: "Explorer", connect: "Contactez-nous", profile: "Profil", top: "Haut", form: { aria: "Formulaire de contact", name: "Nom", phone: "Téléphone", email: "E-mail", message: "Message", consent: "J’accepte de recevoir des notifications par e-mail", submit: "Envoyer", sending: "Envoi du message…", sent: "Merci. Votre message a été envoyé.", failed: "Impossible d’envoyer votre message. Veuillez réessayer." } },
  de: { field: "HF- / Mikrowellen- / Funkforschung", contact: "Kontakt", explore: "Entdecken", connect: "Kontakt", profile: "Profil", top: "Nach oben", form: { aria: "Kontaktformular", name: "Name", phone: "Telefon", email: "E-Mail", message: "Nachricht", consent: "Ich stimme zu, E-Mail-Benachrichtigungen zu erhalten", submit: "Senden", sending: "Nachricht wird gesendet…", sent: "Vielen Dank. Ihre Nachricht wurde gesendet.", failed: "Die Nachricht konnte nicht gesendet werden. Bitte versuchen Sie es erneut." } },
  es: { field: "Investigación en RF / microondas / redes inalámbricas", contact: "Contacto", explore: "Explorar", connect: "Conectar", profile: "Perfil", top: "Arriba", form: { aria: "Formulario de contacto", name: "Nombre", phone: "Teléfono", email: "Correo electrónico", message: "Mensaje", consent: "Acepto recibir notificaciones por correo electrónico", submit: "Enviar", sending: "Enviando mensaje…", sent: "Gracias. Su mensaje se ha enviado.", failed: "No se pudo enviar el mensaje. Inténtelo de nuevo." } },
  ja: { field: "高周波・マイクロ波・無線通信の研究", contact: "お問い合わせ", explore: "探索", connect: "お問い合わせ", profile: "プロフィール", top: "ページ上部", form: { aria: "お問い合わせフォーム", name: "お名前", phone: "電話番号", email: "メールアドレス", message: "メッセージ", consent: "メール通知の受信に同意します", submit: "送信", sending: "送信しています…", sent: "ありがとうございます。メッセージを送信しました。", failed: "送信できませんでした。もう一度お試しください。" } },
  ko: { field: "RF / 마이크로파 / 무선 통신 연구", contact: "문의", explore: "둘러보기", connect: "연락처", profile: "프로필", top: "맨 위로", form: { aria: "문의 양식", name: "이름", phone: "전화번호", email: "이메일", message: "메시지", consent: "이메일 알림 수신에 동의합니다", submit: "보내기", sending: "메시지 전송 중…", sent: "감사합니다. 메시지가 전송되었습니다.", failed: "메시지를 보낼 수 없습니다. 다시 시도해 주세요." } },
  zh: { field: "射频 / 微波 / 无线通信研究", contact: "联系", explore: "探索", connect: "联系", profile: "个人简介", top: "返回顶部", form: { aria: "联系表单", name: "姓名", phone: "电话", email: "电子邮件", message: "留言", consent: "我同意接收电子邮件通知", submit: "提交", sending: "正在发送…", sent: "谢谢！您的留言已发送。", failed: "发送失败，请重试。" } },
};

export function academicCopyFor(locale: SiteLocale): AcademicCopy {
  return locale === "vi" ? EN : ACADEMIC_COPY[locale];
}
