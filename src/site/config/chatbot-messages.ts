import type { SiteLocale } from "./locale";

export interface ChatbotMessages {
  launcher: string;
  openLabel: string;
  panelLabel: string;
  subtitle: string;
  closeLabel: string;
  newChatLabel: string;
  newChatStarted: string;
  welcome: string;
  verificationIdle: string;
  questionLabel: string;
  placeholder: string;
  sendLabel: string;
  disclaimer: string;
  sources: string;
  verificationLoading: string;
  verificationComplete: string;
  verificationExpired: string;
  verificationFailed: string;
  verificationTimedOut: string;
  verificationPrompt: string;
  verificationNext: string;
  verificationReopen: string;
  verificationUnavailable: string;
  securityRequired: string;
  searching: string;
  retry: string;
  requestFailed: string;
  unexpectedError: string;
  emptyResponse: string;
}

export const CHATBOT_MESSAGES: Record<SiteLocale, ChatbotMessages> = {
  en: {
    launcher: "Ask DrBulja AI", openLabel: "Open DrBulja AI assistant", panelLabel: "DrBulja AI research assistant", subtitle: "Research · Products · Services", closeLabel: "Close chatbot", newChatLabel: "New chat", newChatStarted: "New conversation started.",
    welcome: "Hello! Ask me about research, technical publications, products or services on DrBulja. I will use published website content in this language and show relevant sources.",
    verificationIdle: "Verification loads when you open the assistant.", questionLabel: "Your question", placeholder: "Ask a question about DrBulja...", sendLabel: "Send question", disclaimer: "AI answers can be inaccurate. Verify important scientific claims in the original sources. Conversations are stored on the server. Do not share personal or confidential information. New chat clears only the local display.", sources: "Sources",
    verificationLoading: "Loading human verification...", verificationComplete: "Verification complete.", verificationExpired: "Verification expired. Please verify again.", verificationFailed: "Verification failed. Please try again.", verificationTimedOut: "Verification timed out. Please try again.", verificationPrompt: "Complete verification to send a question.", verificationNext: "Complete verification for your next question.", verificationReopen: "Please reopen the assistant to verify again.", verificationUnavailable: "Verification could not load. Check your connection and reopen the chat.", securityRequired: "Please complete the security verification.", searching: "Searching published content and preparing an answer...", retry: "Please try again after verification.", requestFailed: "Sorry, I could not answer your question.", unexpectedError: "Unexpected error", emptyResponse: "Empty assistant response",
  },
  vi: {
    launcher: "Hỏi DrBulja AI", openLabel: "Mở trợ lý DrBulja AI", panelLabel: "Trợ lý nghiên cứu DrBulja AI", subtitle: "Nghiên cứu · Sản phẩm · Dịch vụ", closeLabel: "Đóng chatbot", newChatLabel: "Cuộc trò chuyện mới", newChatStarted: "Đã bắt đầu cuộc trò chuyện mới.",
    welcome: "Xin chào! Hãy hỏi tôi về nghiên cứu, công bố kỹ thuật, sản phẩm hoặc dịch vụ của DrBulja. Tôi sẽ dùng nội dung đã xuất bản bằng ngôn ngữ này và hiển thị nguồn liên quan.",
    verificationIdle: "Xác minh sẽ tải khi bạn mở trợ lý.", questionLabel: "Câu hỏi của bạn", placeholder: "Đặt câu hỏi về DrBulja...", sendLabel: "Gửi câu hỏi", disclaimer: "Câu trả lời AI có thể không chính xác. Hãy kiểm tra các khẳng định khoa học quan trọng trong nguồn gốc. Cuộc trò chuyện được lưu trên máy chủ. Không chia sẻ thông tin cá nhân hoặc bí mật. Cuộc trò chuyện mới chỉ xóa hiển thị trên thiết bị.", sources: "Nguồn",
    verificationLoading: "Đang tải xác minh người dùng...", verificationComplete: "Xác minh hoàn tất.", verificationExpired: "Xác minh đã hết hạn. Vui lòng xác minh lại.", verificationFailed: "Xác minh thất bại. Vui lòng thử lại.", verificationTimedOut: "Xác minh quá thời gian. Vui lòng thử lại.", verificationPrompt: "Hoàn tất xác minh để gửi câu hỏi.", verificationNext: "Hoàn tất xác minh cho câu hỏi tiếp theo.", verificationReopen: "Vui lòng mở lại trợ lý để xác minh.", verificationUnavailable: "Không thể tải xác minh. Hãy kiểm tra kết nối và mở lại chatbot.", securityRequired: "Vui lòng hoàn tất xác minh bảo mật.", searching: "Đang tìm nội dung đã xuất bản và chuẩn bị câu trả lời...", retry: "Vui lòng xác minh rồi thử lại.", requestFailed: "Xin lỗi, tôi không thể trả lời câu hỏi của bạn.", unexpectedError: "Lỗi không xác định", emptyResponse: "Trợ lý trả về nội dung trống",
  },
  fr: {
    launcher: "Demander à DrBulja AI", openLabel: "Ouvrir l’assistant DrBulja AI", panelLabel: "Assistant de recherche DrBulja AI", subtitle: "Recherche · Produits · Services", closeLabel: "Fermer le chatbot", newChatLabel: "Nouvelle discussion", newChatStarted: "Nouvelle discussion démarrée.",
    welcome: "Bonjour ! Posez-moi vos questions sur les recherches, publications techniques, produits ou services de DrBulja. J’utiliserai le contenu publié dans cette langue et afficherai les sources pertinentes.",
    verificationIdle: "La vérification se charge à l’ouverture de l’assistant.", questionLabel: "Votre question", placeholder: "Posez une question sur DrBulja...", sendLabel: "Envoyer la question", disclaimer: "Les réponses de l’IA peuvent être inexactes. Vérifiez les affirmations scientifiques importantes dans les sources originales. Les conversations sont enregistrées sur le serveur. Ne partagez pas de données personnelles ou confidentielles. Une nouvelle discussion efface uniquement l’affichage local.", sources: "Sources",
    verificationLoading: "Chargement de la vérification...", verificationComplete: "Vérification terminée.", verificationExpired: "La vérification a expiré. Recommencez.", verificationFailed: "Échec de la vérification. Réessayez.", verificationTimedOut: "Délai de vérification dépassé. Réessayez.", verificationPrompt: "Terminez la vérification pour envoyer une question.", verificationNext: "Terminez la vérification pour la prochaine question.", verificationReopen: "Rouvrez l’assistant pour effectuer la vérification.", verificationUnavailable: "Impossible de charger la vérification. Vérifiez votre connexion et rouvrez le chat.", securityRequired: "Veuillez terminer la vérification de sécurité.", searching: "Recherche dans le contenu publié et préparation de la réponse...", retry: "Effectuez la vérification puis réessayez.", requestFailed: "Désolé, je n’ai pas pu répondre à votre question.", unexpectedError: "Erreur inattendue", emptyResponse: "Réponse vide de l’assistant",
  },
  de: {
    launcher: "DrBulja AI fragen", openLabel: "DrBulja AI-Assistent öffnen", panelLabel: "DrBulja AI-Forschungsassistent", subtitle: "Forschung · Produkte · Dienstleistungen", closeLabel: "Chatbot schließen", newChatLabel: "Neuer Chat", newChatStarted: "Ein neuer Chat wurde gestartet.",
    welcome: "Hallo! Fragen Sie mich zu Forschung, Fachpublikationen, Produkten oder Dienstleistungen von DrBulja. Ich verwende veröffentlichte Website-Inhalte in dieser Sprache und zeige passende Quellen.",
    verificationIdle: "Die Verifizierung wird beim Öffnen des Assistenten geladen.", questionLabel: "Ihre Frage", placeholder: "Frage zu DrBulja stellen...", sendLabel: "Frage senden", disclaimer: "KI-Antworten können ungenau sein. Prüfen Sie wichtige wissenschaftliche Aussagen in den Originalquellen. Gespräche werden auf dem Server gespeichert. Teilen Sie keine persönlichen oder vertraulichen Daten. Ein neuer Chat löscht nur die lokale Anzeige.", sources: "Quellen",
    verificationLoading: "Verifizierung wird geladen...", verificationComplete: "Verifizierung abgeschlossen.", verificationExpired: "Verifizierung abgelaufen. Bitte erneut verifizieren.", verificationFailed: "Verifizierung fehlgeschlagen. Bitte erneut versuchen.", verificationTimedOut: "Zeitüberschreitung bei der Verifizierung. Bitte erneut versuchen.", verificationPrompt: "Schließen Sie die Verifizierung ab, um eine Frage zu senden.", verificationNext: "Verifizieren Sie sich für die nächste Frage.", verificationReopen: "Öffnen Sie den Assistenten erneut zur Verifizierung.", verificationUnavailable: "Die Verifizierung konnte nicht geladen werden. Prüfen Sie die Verbindung und öffnen Sie den Chat erneut.", securityRequired: "Bitte schließen Sie die Sicherheitsprüfung ab.", searching: "Veröffentlichte Inhalte werden durchsucht und die Antwort vorbereitet...", retry: "Bitte verifizieren und erneut versuchen.", requestFailed: "Leider konnte ich Ihre Frage nicht beantworten.", unexpectedError: "Unerwarteter Fehler", emptyResponse: "Leere Assistentenantwort",
  },
  es: {
    launcher: "Preguntar a DrBulja AI", openLabel: "Abrir el asistente DrBulja AI", panelLabel: "Asistente de investigación DrBulja AI", subtitle: "Investigación · Productos · Servicios", closeLabel: "Cerrar chatbot", newChatLabel: "Nuevo chat", newChatStarted: "Se inició un nuevo chat.",
    welcome: "¡Hola! Pregúnteme sobre investigaciones, publicaciones técnicas, productos o servicios de DrBulja. Usaré el contenido publicado en este idioma y mostraré las fuentes relevantes.",
    verificationIdle: "La verificación se carga al abrir el asistente.", questionLabel: "Su pregunta", placeholder: "Pregunte sobre DrBulja...", sendLabel: "Enviar pregunta", disclaimer: "Las respuestas de la IA pueden ser inexactas. Verifique las afirmaciones científicas importantes en las fuentes originales. Las conversaciones se guardan en el servidor. No comparta datos personales ni confidenciales. Un nuevo chat solo borra la vista local.", sources: "Fuentes",
    verificationLoading: "Cargando verificación...", verificationComplete: "Verificación completada.", verificationExpired: "La verificación caducó. Verifique de nuevo.", verificationFailed: "La verificación falló. Inténtelo de nuevo.", verificationTimedOut: "La verificación agotó el tiempo. Inténtelo de nuevo.", verificationPrompt: "Complete la verificación para enviar una pregunta.", verificationNext: "Complete la verificación para la siguiente pregunta.", verificationReopen: "Vuelva a abrir el asistente para verificar.", verificationUnavailable: "No se pudo cargar la verificación. Compruebe la conexión y vuelva a abrir el chat.", securityRequired: "Complete la verificación de seguridad.", searching: "Buscando contenido publicado y preparando una respuesta...", retry: "Verifique e inténtelo de nuevo.", requestFailed: "Lo siento, no pude responder a su pregunta.", unexpectedError: "Error inesperado", emptyResponse: "Respuesta vacía del asistente",
  },
  ja: {
    launcher: "DrBulja AIに質問", openLabel: "DrBulja AIアシスタントを開く", panelLabel: "DrBulja AI研究アシスタント", subtitle: "研究 · 製品 · サービス", closeLabel: "チャットボットを閉じる", newChatLabel: "新しいチャット", newChatStarted: "新しいチャットを開始しました。",
    welcome: "こんにちは。DrBuljaの研究、技術出版物、製品、サービスについてご質問ください。この言語で公開されているウェブサイトの内容を使用し、関連する情報源を表示します。",
    verificationIdle: "アシスタントを開くと認証が読み込まれます。", questionLabel: "質問", placeholder: "DrBuljaについて質問...", sendLabel: "質問を送信", disclaimer: "AIの回答は正確でない場合があります。重要な科学的主張は元の情報源で確認してください。 会話はサーバーに保存されます。個人情報や機密情報を入力しないでください。新しいチャットでは端末上の表示のみが消去されます。", sources: "情報源",
    verificationLoading: "認証を読み込んでいます...", verificationComplete: "認証が完了しました。", verificationExpired: "認証の有効期限が切れました。再認証してください。", verificationFailed: "認証に失敗しました。もう一度お試しください。", verificationTimedOut: "認証がタイムアウトしました。もう一度お試しください。", verificationPrompt: "質問を送信するには認証を完了してください。", verificationNext: "次の質問のために認証を完了してください。", verificationReopen: "アシスタントを開き直して認証してください。", verificationUnavailable: "認証を読み込めませんでした。接続を確認し、チャットを開き直してください。", securityRequired: "セキュリティ認証を完了してください。", searching: "公開コンテンツを検索し、回答を準備しています...", retry: "認証後にもう一度お試しください。", requestFailed: "申し訳ありません。質問に回答できませんでした。", unexpectedError: "予期しないエラー", emptyResponse: "アシスタントから空の回答が返されました",
  },
  ko: {
    launcher: "DrBulja AI에 질문", openLabel: "DrBulja AI 도우미 열기", panelLabel: "DrBulja AI 연구 도우미", subtitle: "연구 · 제품 · 서비스", closeLabel: "챗봇 닫기", newChatLabel: "새 채팅", newChatStarted: "새 채팅을 시작했습니다.",
    welcome: "안녕하세요! DrBulja의 연구, 기술 출판물, 제품 또는 서비스에 대해 질문해 주세요. 이 언어로 게시된 웹사이트 콘텐츠를 사용하고 관련 출처를 표시합니다.",
    verificationIdle: "도우미를 열면 인증이 로드됩니다.", questionLabel: "질문", placeholder: "DrBulja에 대해 질문하세요...", sendLabel: "질문 보내기", disclaimer: "AI 답변은 부정확할 수 있습니다. 중요한 과학적 주장은 원본 출처에서 확인하세요. 대화는 서버에 저장됩니다. 개인정보나 기밀 정보를 입력하지 마세요. 새 채팅은 기기의 표시 내용만 지웁니다.", sources: "출처",
    verificationLoading: "인증을 불러오는 중...", verificationComplete: "인증이 완료되었습니다.", verificationExpired: "인증이 만료되었습니다. 다시 인증하세요.", verificationFailed: "인증에 실패했습니다. 다시 시도하세요.", verificationTimedOut: "인증 시간이 초과되었습니다. 다시 시도하세요.", verificationPrompt: "질문을 보내려면 인증을 완료하세요.", verificationNext: "다음 질문을 위해 인증을 완료하세요.", verificationReopen: "도우미를 다시 열어 인증하세요.", verificationUnavailable: "인증을 불러올 수 없습니다. 연결을 확인하고 채팅을 다시 여세요.", securityRequired: "보안 인증을 완료하세요.", searching: "게시된 콘텐츠를 검색하고 답변을 준비하는 중...", retry: "인증 후 다시 시도하세요.", requestFailed: "죄송합니다. 질문에 답변하지 못했습니다.", unexpectedError: "예기치 않은 오류", emptyResponse: "도우미의 응답이 비어 있습니다",
  },
  zh: {
    launcher: "询问 DrBulja AI", openLabel: "打开 DrBulja AI 助手", panelLabel: "DrBulja AI 研究助手", subtitle: "研究 · 产品 · 服务", closeLabel: "关闭聊天机器人", newChatLabel: "新对话", newChatStarted: "已开始新对话。",
    welcome: "您好！您可以询问 DrBulja 的研究、技术出版物、产品或服务。我会使用以当前语言发布的网站内容，并显示相关来源。",
    verificationIdle: "打开助手后将加载验证。", questionLabel: "您的问题", placeholder: "询问有关 DrBulja 的问题...", sendLabel: "发送问题", disclaimer: "AI 回答可能不准确。请在原始来源中核实重要的科学论述。 对话会保存在服务器上。请勿分享个人信息或机密信息。新对话仅清除本地显示。", sources: "来源",
    verificationLoading: "正在加载验证...", verificationComplete: "验证完成。", verificationExpired: "验证已过期，请重新验证。", verificationFailed: "验证失败，请重试。", verificationTimedOut: "验证超时，请重试。", verificationPrompt: "完成验证后即可发送问题。", verificationNext: "请完成验证以提出下一个问题。", verificationReopen: "请重新打开助手进行验证。", verificationUnavailable: "无法加载验证。请检查网络连接并重新打开聊天。", securityRequired: "请完成安全验证。", searching: "正在搜索已发布内容并准备回答...", retry: "请完成验证后重试。", requestFailed: "抱歉，我无法回答您的问题。", unexpectedError: "意外错误", emptyResponse: "助手返回了空回答",
  },
};
