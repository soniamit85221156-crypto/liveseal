/**
 * LiveSeal — Chunk 2: Master 3-Language Dictionary, Formatters & Voice Dialogues
 * Target path in repository: liveseal/js/i18n.js
 *
 * Design principles:
 * - Zero external dependencies; works via plain <script src="js/i18n.js"></script>
 *   on GitHub Pages, HTTPS, localhost, Android Acode / file:// WebViews, and Node tests.
 * - 100% key and {placeholder} parity across Hindi ('hi'), Hinglish ('hing'), and English ('en').
 * - Pure language rules: zero English 'am/pm' or 'Pending' leaks in Hindi; zero Devanagari
 *   leaks in Hinglish or English; 1-line compact category labels for 360px mobile grids.
 * - Non-destructive DOM localization (applyDOM) updates text/placeholders/aria in-place
 *   so live camera streams, video playback, and form inputs NEVER reset on language switch.
 * - Houses all 17+ Personal Voice Guide dialogues with deterministic audio clip paths
 *   ('audio/{lang}/{key}.mp3') ready for Chunk 4 (voice.js).
 * - Built-in runtime auditDictionary() verifies key parity, placeholder parity, script purity,
 *   and Chunk 1 (store.js) enum coverage on demand.
 */
(function (root, factory) {
  'use strict';
  var api = factory(root);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.LiveSealI18n = api;
  }
}(typeof globalThis !== 'undefined' ? globalThis : (typeof window !== 'undefined' ? window : this), function (root) {
  'use strict';

  /* =========================================================================
   * 1. SUPPORTED LANGUAGES, LOCALE METADATA & MONTH TABLES
   * ========================================================================= */

  var SUPPORTED_LANGS = Object.freeze(['hi', 'hing', 'en']);
  var DEFAULT_LANG = 'hi';

  var LOCALE_META = Object.freeze({
    hi: Object.freeze({
      code: 'hi',
      htmlLang: 'hi',
      speechLang: 'hi-IN',
      fallbackSpeechLang: 'hi',
      nativeName: 'हिंदी',
      dir: 'ltr'
    }),
    hing: Object.freeze({
      code: 'hing',
      htmlLang: 'hi-Latn',
      speechLang: 'en-IN',
      fallbackSpeechLang: 'hi-IN',
      nativeName: 'Hinglish',
      dir: 'ltr'
    }),
    en: Object.freeze({
      code: 'en',
      htmlLang: 'en',
      speechLang: 'en-IN',
      fallbackSpeechLang: 'en-US',
      nativeName: 'English',
      dir: 'ltr'
    })
  });

  var MONTHS_SHORT = Object.freeze({
    hi: Object.freeze(['जन', 'फ़र', 'मार्च', 'अप्रै', 'मई', 'जून', 'जुल', 'अग', 'सित', 'अक्टू', 'नव', 'दिसं']),
    hing: Object.freeze(['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']),
    en: Object.freeze(['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'])
  });

  var STATUS_COLORS = Object.freeze({
    live: 'green',
    incomplete: 'amber',
    offline: 'slate',
    changed: 'red',
    decided: 'blue'
  });

  var VOICE_DLG_PREFIX = 'voice.dlg.';

  /* =========================================================================
   * 2. MASTER 3-LANGUAGE DICTIONARY (GENERATED & STATICALLY AUDITED)
   * ========================================================================= */

  var DICTIONARY =
  {
    "hi": {
      "action.add": "जोड़ें",
      "action.back": "वापस",
      "action.cancel": "रद्द करें",
      "action.clear": "साफ़ करें",
      "action.close": "बंद करें",
      "action.confirm": "पक्का करें",
      "action.continue": "आगे बढ़ें",
      "action.copied": "कॉपी हो गया",
      "action.copy": "कॉपी करें",
      "action.delete": "हटाएँ",
      "action.done": "हो गया",
      "action.off": "बंद",
      "action.on": "चालू",
      "action.open": "खोलें",
      "action.remove": "हटाएँ",
      "action.retry": "दोबारा कोशिश करें",
      "action.save": "सेव करें",
      "app.loading": "LiveSeal तैयार हो रहा है...",
      "app.name": "LiveSeal",
      "app.tagline": "असली लाइव वीडियो सबूत — बिना एडिट, बिना शक",
      "aria.close_modal": "विंडो बंद करें",
      "aria.compare_slider": "पहले और बाद की तुलना स्लाइडर",
      "aria.open_guide": "गाइड खोलें",
      "aria.open_settings": "सेटिंग्स खोलें",
      "aria.pin_keypad": "6-अंक PIN कीपैड",
      "aria.record_shutter": "लाइव रिकॉर्डिंग शुरू या बंद करें",
      "aria.video_timeline": "वीडियो टाइमलाइन",
      "aria.voice_toggle": "वॉइस गाइड चालू या चुप करें",
      "aria.zoom_slider": "ज़ूम स्तर बदलें",
      "audio_audit.fallback_on": "आवाज़ चालू थी (ब्राउज़र फ़ॉलबैक — असली माइक सक्रिय नहीं था)",
      "audio_audit.gesture_note": "मूक/हाथ-इशारा मोड चुना गया था",
      "audio_audit.off": "आवाज़ शुरू से बंद थी",
      "audio_audit.recorded": "आवाज़ पूरी रिकॉर्डिंग में दर्ज हुई",
      "audio_audit.silent": "चेतावनी: माइक चालू था, लेकिन वीडियो लगभग शांत रहा",
      "audio_audit.turned_off_mid": "चेतावनी: रिकॉर्डिंग के बीच आवाज़ बंद की गई थी",
      "cam.all_steps_done": "सभी स्टेप पूरे हो गए",
      "cam.audio_off": "आवाज़: बंद",
      "cam.audio_on": "आवाज़: चालू",
      "cam.city_off": "शहर अनुमान: बंद",
      "cam.city_on": "शहर अनुमान: चालू (सर्वर चाहिए)",
      "cam.code_hint": "यह 4-अंक कोड बोलें या हाथ से इशारा करें",
      "cam.code_label": "कोड",
      "cam.discard_confirm": "हाँ, हटाएँ",
      "cam.discard_desc": "अगर आप अभी बाहर निकलते हैं, तो यह अधूरा हिस्सा तुरंत मिट जाएगा और कोई सबूत सेव नहीं होगा।",
      "cam.discard_keep": "रिकॉर्डिंग जारी रखें",
      "cam.discard_title": "रिकॉर्डिंग छोड़ दें?",
      "cam.fallback_notice": "ब्राउज़र कैमरा उपलब्ध नहीं था — प्रीव्यू टेस्ट फ्रेम चल रहा है।",
      "cam.front_tag": "फ़्रंट कैमरा (सीधा सेव होगा)",
      "cam.gesture_mode": "शोर/मूक मोड (हाथ इशारा)",
      "cam.light_off": "लाइट जाँच: बंद",
      "cam.light_on": "लाइट जाँच: चालू",
      "cam.lock_1x": "1x लॉक",
      "cam.mark_step": "स्टेप पूरा हुआ ({current}/{total})",
      "cam.min_sec_hint": "कम से कम 3 सेकंड रिकॉर्ड करें",
      "cam.privacy_banner": "शुरू करने से पहले पता, फ़ोन नंबर या आईडी कागज़/उंगली से ढँक दें।",
      "cam.ready_mic_off": "माइक जाँच: माइक बंद है",
      "cam.ready_mic_ok": "माइक जाँच: आवाज़ सुन रहा है",
      "cam.ready_mic_quiet": "माइक जाँच: अभी कोई आवाज़ नहीं आ रही",
      "cam.ready_mic_unavailable": "माइक उपलब्ध नहीं (डेमो/मूक मोड)",
      "cam.rec_badge": "रिकॉर्डिंग चालू",
      "cam.sensitive_modal_desc": "इस रिक्वेस्ट में संवेदनशील शब्द मिले हैं ({words})। कभी भी OTP, पासवर्ड, बैंक खाता, कार्ड, आधार या पैन वीडियो में न दिखाएँ।",
      "cam.sensitive_modal_title": "रुकें — संवेदनशील जानकारी न दिखाएँ!",
      "cam.settings_locked": "रिकॉर्डिंग के दौरान सेटिंग्स बंद रहती हैं।",
      "cam.start_btn": "रिकॉर्ड शुरू करें",
      "cam.stop_btn": "रोकें और सेव करें",
      "cam.suspicious_btn": "यह माँग ग़लत है — बंद करें",
      "cam.suspicious_confirm_desc": "कैमरा तुरंत बंद हो जाएगा और कोई वीडियो नहीं बनेगा। यह माँग संदिग्ध के रूप में दर्ज हो जाएगी।",
      "cam.suspicious_confirm_title": "संदिग्ध माँग बंद करें?",
      "cam.switch_camera": "कैमरा बदलें",
      "cat.docs": "कागज़ात",
      "cat.full.docs": "कागज़ात / दस्तावेज़",
      "cat.full.item": "कोई भी सामान",
      "cat.full.other": "अन्य चीज़",
      "cat.full.parcel": "पार्सल / डिलीवरी बॉक्स",
      "cat.full.room": "कमरा / जगह",
      "cat.full.vehicle": "गाड़ी / वाहन",
      "cat.full.work": "काम / डिलीवरी",
      "cat.item": "सामान",
      "cat.other": "अन्य",
      "cat.own_screen_toggle": "इसी फ़ोन की स्क्रीन दिखानी है?",
      "cat.parcel": "पार्सल",
      "cat.room": "कमरा",
      "cat.tip.docs": "कैमरा सीधे ऊपर से रखें ताकि परछाई न पड़े और चारों किनारे साफ़ दिखें।",
      "cat.tip.item": "साफ़ रोशनी में चारों तरफ़ और ज़रूरी हिस्से धीरे घुमाकर दिखाएँ।",
      "cat.tip.other": "साफ़ रोशनी में पूरी चीज़ और ज़रूरी डिटेल बिना हिलाए दिखाएँ।",
      "cat.tip.own_screen": "इसी फ़ोन की स्क्रीन दिखाने के लिए दूसरे फ़ोन या शीशे की ज़रूरत होगी।",
      "cat.tip.parcel": "पहले बंद सील और चारों कोने दिखाएँ। बॉक्स हाथ से घुमाएँ, फ़ोन टेढ़ा न करें।",
      "cat.tip.room": "एक कोने से शुरू करके चारों दीवारें और फ़र्श धीरे-धीरे दिखाएँ।",
      "cat.tip.vehicle": "दिन की रोशनी में चारों तरफ़ धीरे चलकर पूरी बॉडी और नज़दीकी हिस्सा दिखाएँ।",
      "cat.tip.work": "पूरा हुआ काम साफ़ रोशनी में दिखाएँ ताकि सामने वाला तुरंत जाँच सके।",
      "cat.vehicle": "गाड़ी",
      "cat.work": "काम",
      "check.computing": "वीडियो की SHA-256 पहचान निकल रही है...",
      "check.file_size": "फ़ाइल साइज़",
      "check.hash_label": "वीडियो पहचान कोड (SHA-256)",
      "check.match_found": "पक्का मेल मिला! यह वीडियो पुरानी पर्ची ({code}) से 100% मेल खाता है।",
      "check.match_locked": "लॉक की गई पर्ची ({code}) से मेल मिला। विवरण देखने के लिए पहले PIN से खोलें।",
      "check.no_match": "इस डिवाइस की किसी सेव पर्ची से मेल नहीं मिला। हो सकता है वीडियो बदला/कम्प्रेस हुआ हो या पर्ची यहाँ सेव न हो।",
      "check.pick_file": "फ़ोन वाला वीडियो चुनें",
      "check.subtitle": "फ़ोन में डाउनलोड वीडियो को यहाँ चुनकर जाँचें कि वह पुरानी पहचान पर्ची से मेल खाता है या नहीं।",
      "check.title": "पुरानी कॉपी जाँचें",
      "chunk.missing": "हिस्सा ग़ायब",
      "chunk.ok": "सुरक्षित (कोई कट नहीं)",
      "chunk.tampered": "बदलाव मिला",
      "city.off": "बंद (कोई लोकेशन दर्ज नहीं)",
      "city.requires_backend": "अनुमानित शहर जाँच के लिए सर्वर कनेक्शन ज़रूरी है",
      "compare.after": "बाद में",
      "compare.before": "पहले",
      "compare.issue_warning": "ध्यान दें: चुने गए वीडियो में से एक अधूरा, बिना इंटरनेट या बदलाव वाला है।",
      "compare.light_disclaimer": "रोशनी या कैमरे का एंगल बदलने से तस्वीर में फ़र्क दिख सकता है।",
      "compare.locked_excluded": "PIN-लॉक वीडियो खुलने के बाद ही तुलना में दिखते हैं।",
      "compare.select_a": "पहला सबूत चुनें",
      "compare.select_b": "दूसरा सबूत चुनें",
      "compare.title": "पहले और बाद की तुलना",
      "conn.offline": "ऑफ़लाइन",
      "conn.online": "ऑनलाइन",
      "decision.approved": "सब ठीक है",
      "decision.hold_hint": "पक्का करने के लिए बटन को 2 सेकंड तक दबाकर रखें। एक बार लॉक होने के बाद यह नहीं बदलेगा।",
      "decision.hold_progress": "दबाए रखें...",
      "decision.locked_summary": "फ़ैसला दर्ज: {outcome} • {time}",
      "decision.need_new_request": "नई जाँच के लिए नया रिक्वेस्ट लिंक बनाएँ।",
      "decision.pending": "बाकी है",
      "decision.reRecord": "दोबारा वीडियो माँगें",
      "decision.section_title": "माँगने वाले का फ़ैसला (निजी चाबी)",
      "err.already_decided": "इस सबूत पर फ़ैसला पहले से दर्ज है।",
      "err.camera_permission_denied": "कैमरा या माइक की अनुमति नहीं मिली। ब्राउज़र सेटिंग में कैमरा चालू करें।",
      "err.camera_unavailable": "इस डिवाइस पर लाइव कैमरा नहीं मिल सका।",
      "err.copy_failed": "कॉपी नहीं हो सका — कृपया टेक्स्ट चुनकर खुद कॉपी करें।",
      "err.corrupted_state_recovered": "पुराना टूटा डेटा साफ़ करके ऐप को सुरक्षित रीसेट कर दिया गया।",
      "err.decision_locked": "इस सबूत पर फ़ैसला पहले ही लॉक हो चुका है, इसे बदला नहीं जा सकता।",
      "err.draft_serialize_failed": "अधूरा ड्राफ़्ट सेव नहीं हो सका।",
      "err.duration_too_short_for_live": "लाइव मोहर के लिए वीडियो कम से कम 3 सेकंड का होना ज़रूरी है।",
      "err.file_read_failed": "चुनी गई फ़ाइल पढ़ी नहीं जा सकी। कृपया दूसरी वीडियो फ़ाइल चुनें।",
      "err.folder_name_required": "कृपया फ़ोल्डर का नाम लिखें।",
      "err.folder_normalization_failed": "केस फ़ोल्डर नहीं बन सका।",
      "err.folder_not_found": "यह केस फ़ोल्डर नहीं मिला।",
      "err.hash_already_sealed": "पहचान कोड पहले से लॉक है, इसे बदला नहीं जा सकता।",
      "err.https_backend_url_required": "सर्वर लिंक सुरक्षित https:// से शुरू होना चाहिए।",
      "err.invalid_buyer_key": "मंज़ूरी देने के लिए माँगने वाले की असली निजी चाबी ज़रूरी है।",
      "err.invalid_draft": "ड्राफ़्ट डेटा सही नहीं है।",
      "err.invalid_folder_input": "फ़ोल्डर की जानकारी सही नहीं है।",
      "err.invalid_hash": "अमान्य पहचान कोड।",
      "err.invalid_hashed_pin": "PIN सुरक्षा कोड अमान्य है। कृपया 6 अंकों का PIN दोबारा सेट करें।",
      "err.invalid_id": "अमान्य पहचान संख्या।",
      "err.invalid_language": "अमान्य भाषा विकल्प।",
      "err.invalid_link": "यह LiveSeal लिंक सही नहीं या अधूरा है।",
      "err.invalid_media_input": "वीडियो फ़ाइल डेटा सही नहीं है।",
      "err.invalid_outcome": "अमान्य फ़ैसला विकल्प।",
      "err.invalid_patch": "बदलाव का डेटा सही नहीं है।",
      "err.invalid_proof_input": "वीडियो सबूत की जानकारी अधूरी है।",
      "err.invalid_request_input": "रिक्वेस्ट की जानकारी सही नहीं है।",
      "err.invalid_status": "अमान्य स्थिति।",
      "err.invalid_target": "लक्ष्य सही नहीं है।",
      "err.invalid_theme": "अमान्य थीम विकल्प।",
      "err.invalid_thumbnail_format": "थंबनेल फ़ॉर्मेट समर्थित नहीं है।",
      "err.invalid_ui_ctx": "स्क्रीन स्थिति अमान्य है।",
      "err.invalid_voice_patch": "वॉइस सेटिंग सही नहीं है।",
      "err.link_not_found": "इस लिंक का सबूत इस डिवाइस पर नहीं मिला। (अलग फ़ोन पर सिंक के लिए चरण 2 सर्वर चाहिए।)",
      "err.media_clear_failed": "सभी वीडियो फ़ाइलें साफ़ करने में दिक्कत आई।",
      "err.media_delete_failed": "वीडियो फ़ाइल हटाने में दिक्कत आई।",
      "err.media_read_failed": "सेव किया गया वीडियो लोड नहीं हो सका।",
      "err.media_write_aborted": "वीडियो सेव करने की प्रक्रिया बीच में रुक गई।",
      "err.media_write_failed": "वीडियो फ़ाइल सेव नहीं हो सकी। कृपया जगह खाली करके कोशिश करें।",
      "err.need_two_proofs_compare": "तुलना के लिए कम से कम 2 अनलॉक सबूत चाहिए।",
      "err.no_linked_request": "यह वीडियो किसी रिक्वेस्ट लिंक से जुड़ा नहीं है।",
      "err.non_live_cannot_promote_to_live": "अधूरे या बिना इंटरनेट बने वीडियो को लाइव नहीं बनाया जा सकता। नया वीडियो बनाएँ।",
      "err.pin_locked_out": "कई ग़लत कोशिशों के कारण यह अभी लॉक है। कृपया {time} बाद प्रयास करें।",
      "err.pin_must_be_6_digits": "PIN ठीक 6 अंकों का होना चाहिए (0–9)।",
      "err.pin_wrong": "ग़लत PIN डाला गया है।",
      "err.proof_normalization_failed": "सबूत तैयार नहीं हो सका।",
      "err.proof_not_found": "यह वीडियो सबूत इस डिवाइस पर नहीं मिला।",
      "err.quota_exceeded": "फ़ोन की ब्राउज़र मेमोरी भर गई है। कृपया पुराने वीडियो हटाकर दोबारा कोशिश करें।",
      "err.request_cancelled": "यह रिक्वेस्ट रद्द की जा चुकी है।",
      "err.request_flagged_suspicious": "यह रिक्वेस्ट संदिग्ध दर्ज होने के कारण बंद है।",
      "err.request_normalization_failed": "रिक्वेस्ट लिंक नहीं बन सका।",
      "err.request_not_found": "यह रिक्वेस्ट लिंक नहीं मिला।",
      "err.request_not_open": "यह रिक्वेस्ट अब खुला नहीं है।",
      "err.retention_locked_by_request": "ऑटो-डिलीट समय माँगने वाले ने लॉक किया है — इसे बदला नहीं जा सकता।",
      "err.serialize_failed": "डेटा तैयार करने में तकनीकी दिक्कत आई।",
      "err.status_not_live": "सिर्फ़ पक्के लाइव (हरे) वीडियो पर ही मंज़ूरी दर्ज की जा सकती है।",
      "err.storage_write_failed": "डेटा सेव नहीं हो सका। ब्राउज़र स्टोरेज अनुमति जाँचें।",
      "err.tampered_cannot_revert_to_live": "बदलाव मिले वीडियो को दोबारा असली लाइव नहीं बनाया जा सकता।",
      "err.thumbnail_too_large": "थंबनेल साइज़ सीमा से बड़ा है।",
      "err.ui_ctx_serialize_failed": "स्क्रीन स्थिति सेव नहीं हो सकी।",
      "err.unknown_error": "कुछ गड़बड़ हो गई। कृपया दोबारा कोशिश करें।",
      "err.use_record_decision": "फ़ैसला दर्ज करने के लिए निजी चाबी वाला बटन इस्तेमाल करें।",
      "facing.environment": "पीछे का कैमरा",
      "facing.fallback_canvas": "प्रीव्यू फ़ॉलबैक कैमरा",
      "facing.user": "फ़्रंट कैमरा (सीधा सेव)",
      "folder.add_proof_btn": "सबूत जोड़ें",
      "folder.added_toast": "फ़ोल्डर में जुड़ गया।",
      "folder.already_in_folder": "पहले से इस फ़ोल्डर में है",
      "folder.count.changed": "{n} बदलाव",
      "folder.count.decided": "{n} फ़ैसला लॉक",
      "folder.count.expired": "{n} पर्ची बची",
      "folder.count.incomplete": "{n} अधूरा",
      "folder.count.live": "{n} लाइव",
      "folder.count.offline": "{n} ऑफ़लाइन",
      "folder.created_toast": "नया केस फ़ोल्डर बन गया।",
      "folder.delete_confirm": "क्या यह फ़ोल्डर हटाएँ? अंदर के वीडियो सबूत सुरक्षित रहेंगे, वे डिलीट नहीं होंगे।",
      "folder.deleted_toast": "फ़ोल्डर हट गया (अंदर के सबूत सुरक्षित हैं)।",
      "folder.empty_items": "इस फ़ोल्डर में अभी कोई सबूत नहीं जोड़ा गया है।",
      "folder.empty_list": "अभी कोई केस फ़ोल्डर नहीं है।",
      "folder.items_count": "{count} सबूत",
      "folder.locked_title": "लॉक केस फ़ोल्डर",
      "folder.name_label": "फ़ोल्डर का नाम",
      "folder.name_placeholder": "जैसे: दिसंबर ऑर्डर, मकान हैंडओवर...",
      "folder.new_btn": "नया फ़ोल्डर बनाएँ",
      "folder.open_folder_btn": "फ़ोल्डर खोलें",
      "folder.pick_modal_title": "केस फ़ोल्डर में जोड़ें",
      "folder.pin_optional": "फ़ोल्डर पर 6-अंक PIN (वैकल्पिक)",
      "folder.removed_toast": "फ़ोल्डर से हटा दिया गया।",
      "folder.share_3line": "फ़ोल्डर 3-लाइन कॉपी",
      "folder.subtitle": "एक सौदे या काम के कई वीडियो एक जगह रखें। हर वीडियो का अपना अलग भरोसा स्टेटस रहेगा।",
      "folder.title": "केस फ़ोल्डर",
      "folder.two_layer_note": "फ़ोल्डर खुलने पर भी अंदर अलग से PIN-लॉक वीडियो अपना PIN माँगेंगे।",
      "guide.card_changed_desc": "फ़ाइल या पहचान पर्ची में बदलाव पकड़ा गया। सभी हरे बैज हट जाते हैं — नया लाइव वीडियो माँगें।",
      "guide.card_changed_title": "लाल — बदलाव मिला",
      "guide.card_decided_desc": "माँगने वाले ने अपनी निजी चाबी से फ़ैसला लॉक कर दिया है। यह सिर्फ़ पढ़ने के लिए है, बदला नहीं जा सकता।",
      "guide.card_decided_title": "नीला — फ़ैसला लॉक",
      "guide.card_incomplete_desc": "वीडियो 3 सेकंड से छोटा था या बीच में कॉल/कैंसल से रुक गया। इस पर मोहर नहीं लगती।",
      "guide.card_incomplete_title": "पीला — अधूरा",
      "guide.card_live_desc": "वीडियो लाइव कैमरे से लगातार बना (कम से कम 3 सेकंड, इंटरनेट चालू) और कोई छेड़छाड़ नहीं मिली।",
      "guide.card_live_title": "हरा — असली लाइव",
      "guide.card_offline_desc": "बिना इंटरनेट के रिकॉर्ड हुआ, इसलिए असली समय की पुष्टि नहीं हो सकी। इसे हरा बैज कभी नहीं मिलता।",
      "guide.card_offline_title": "ग्रे — बिना इंटरनेट",
      "guide.demo_warning": "यह सिर्फ़ समझने के लिए है — असली सबूत नहीं।",
      "guide.five_status_heading": "5 स्थिति और भरोसे के नियम",
      "guide.sample_badge": "नमूना",
      "guide.sample_preview_heading": "नमूना स्थिति झलक (केवल समझने हेतु)",
      "guide.scope_browser_desc": "लाइव कैमरा, माइक Ready Check, 1x लॉक, 3 भाषाएँ, वॉइस गाइड, 2 लिंक रिक्वेस्ट, केस फ़ोल्डर, 6-अंक PIN, असली QR, 3-लाइन कॉपी, ज़ूम और तुलना, और पुरानी कॉपी SHA-256 जाँच।",
      "guide.scope_browser_title": "अभी आपके फ़ोन ब्राउज़र में चलता है:",
      "guide.scope_heading": "ब्राउज़र बनाम लाइव सर्वर (सच्ची सीमा)",
      "guide.scope_server_desc": "असली इंटरनेट UTC घड़ी, दो अलग फ़ोनों के बीच लाइव लिंक सिंक, धीमे नेट पर % अपलोड व Retry, नेटवर्क शहर अनुमान और संदिग्ध माँग ब्लॉक।",
      "guide.scope_server_title": "बाद में छोटे सर्वर (चरण 2) से जुड़ेगा:",
      "guide.title": "LiveSeal कैसे काम करता है?",
      "home.category_label": "आप किस चीज़ का सबूत बना रहे हैं?",
      "home.compare_btn": "पहले और बाद की तुलना करें",
      "home.compare_need_two": "तुलना करने के लिए कम से कम 2 अनलॉक वीडियो ज़रूरी हैं।",
      "home.custom_title_label": "छोटा नाम (वैकल्पिक)",
      "home.custom_title_placeholder": "जैसे: ऑर्डर बॉक्स, किराया कमरा...",
      "home.draft_banner_desc": "अधूरी क्लिप पर मोहर नहीं लगती। कृपया नया लाइव वीडियो बनाएँ।",
      "home.draft_banner_title": "पिछली रिकॉर्डिंग बीच में रुक गई थी",
      "home.draft_dismiss": "संदेश हटाएँ",
      "home.guided_steps_label": "गाइडेड स्टेप चुनें (अधिकतम 5)",
      "home.locked_item_title": "PIN से लॉक सबूत",
      "home.mode_label": "रिकॉर्डिंग का तरीका",
      "home.recent_empty": "अभी कोई सबूत सेव नहीं है। ऊपर से पहला लाइव वीडियो बनाएँ।",
      "home.recent_title": "हाल के सबूत",
      "home.start_cta": "लाइव वीडियो शुरू करें",
      "home.title": "नया लाइव सबूत बनाएँ",
      "inspect.audio": "आवाज़ की जाँच",
      "inspect.camera": "कैमरा",
      "inspect.chunk_row": "हिस्सा {index} ({start}–{end}) — {state}",
      "inspect.chunks_title": "वीडियो के हिस्से (बिना कट जाँच)",
      "inspect.city": "अनुमानित शहर",
      "inspect.decision": "फ़ैसला",
      "inspect.length": "लंबाई",
      "inspect.light": "लाइट की जाँच",
      "inspect.receipt_id": "डिजिटल पहचान कोड",
      "inspect.retention": "ऑटो-डिलीट नियम",
      "inspect.status": "स्थिति",
      "inspect.time": "समय",
      "inspect.time_source": "घड़ी का स्रोत",
      "inspect.title": "पूरी जाँच रिपोर्ट देखें",
      "inspect.voice_guide_note": "रिकॉर्डिंग में वॉइस गाइड",
      "inspect.voice_guide_off": "रिकॉर्डिंग के समय शांत था",
      "inspect.voice_guide_on": "इयरफ़ोन गाइड चालू था (वीडियो फ़ाइल में सेव नहीं)",
      "lang.en": "अंग्रेज़ी",
      "lang.hi": "हिंदी",
      "lang.hing": "हिंग्लिश",
      "light_audit.off": "लाइट जाँच बंद थी",
      "light_audit.on_browser_only": "हल्की लाइट जाँच चालू रही (नोट: ब्राउज़र स्तर पर यह हर दूसरी स्क्रीन की नकल रोकने की पक्की गारंटी नहीं दे सकती)",
      "light_audit.turned_off_mid": "चेतावनी: रिकॉर्डिंग के बीच लाइट जाँच बंद की गई थी",
      "media_state.available": "वीडियो उपलब्ध",
      "media_state.expired": "वीडियो हटा, पर्ची बची",
      "media_state.locked": "PIN से लॉक",
      "media_state.missing": "वीडियो फ़ाइल उपलब्ध नहीं",
      "media_state.receipt_only": "सिर्फ़ पहचान पर्ची",
      "mode.guided": "स्टेप-बाय-स्टेप (60 सेकंड)",
      "mode.guided_desc": "हर ज़रूरी हिस्सा तय स्टेप के साथ रिकॉर्ड करें।",
      "mode.guided_short": "60 सेकंड गाइडेड",
      "mode.quick": "झटपट (15 सेकंड)",
      "mode.quick_desc": "सीधा छोटा लाइव वीडियो, बिना स्टेप लिस्ट के।",
      "mode.quick_short": "15 सेकंड झटपट",
      "nav.check": "जाँच",
      "nav.folders": "फ़ोल्डर",
      "nav.guide": "गाइड",
      "nav.home": "होम",
      "nav.request": "माँगें",
      "nav.settings": "सेटिंग्स",
      "pin.attempts_left": "ग़लत PIN। बची कोशिशें: {count}",
      "pin.change_btn": "PIN बदलें",
      "pin.enabled_badge": "PIN लॉक चालू है",
      "pin.gate_subtitle": "देखने के लिए 6 अंकों का PIN डालें। 5 गलत कोशिशों पर यह 15 मिनट के लिए लॉक हो जाएगा।",
      "pin.gate_title_folder": "यह केस फ़ोल्डर PIN से लॉक है",
      "pin.gate_title_proof": "यह वीडियो PIN से लॉक है",
      "pin.input_placeholder": "6 अंकों का PIN लिखें",
      "pin.lockout_msg": "5 ग़लत कोशिशें पूरी हुईं। कृपया {time} बाद दोबारा कोशिश करें।",
      "pin.remove_btn": "PIN हटाएँ",
      "pin.removed_toast": "PIN लॉक हटा दिया गया।",
      "pin.save_btn": "PIN सेव करें",
      "pin.saved_toast": "6-अंक PIN लॉक लग गया।",
      "pin.section_title": "6-अंक PIN सुरक्षा",
      "pin.unlock_btn": "खोलें",
      "report.paper_warning": "सिर्फ़ कागज़ या PDF पर भरोसा न करें — हमेशा QR स्कैन करके असली वीडियो जाँचें।",
      "report.preview_url_note": "यह ब्राउज़र प्रीव्यू लिंक है — अलग-अलग फ़ोन पर लाइव सिंक चरण 2 सर्वर जुड़ने पर चालू होगा।",
      "report.print_btn": "प्रिंट / PDF सेव करें",
      "report.qr_caption": "असली वीडियो जाँचने के लिए दूसरे फ़ोन से QR स्कैन करें",
      "report.title": "रिपोर्ट और QR पर्ची",
      "req.add_step_btn": "स्टेप जोड़ें",
      "req.buyer_link_hint": "इसे अपने पास संभालकर रखें। इसी से आप 2-सेकंड होल्ड करके अंतिम फ़ैसला लॉक कर पाएँगे।",
      "req.buyer_link_title": "2. आपकी निजी चाबी लिंक (किसी को न भेजें!)",
      "req.create_btn": "2 अलग लिंक बनाएँ",
      "req.custom_step_placeholder": "अपना अलग स्टेप लिखें (जैसे: वारंटी कार्ड दिखाएँ)",
      "req.generated_title": "दोनों अलग लिंक तैयार हैं",
      "req.max_steps_hint": "अधिकतम 5 स्टेप चुने जा सकते हैं।",
      "req.max_views_label": "अधिकतम कितनी बार दिखे?",
      "req.note_label": "अतिरिक्त निर्देश (वैकल्पिक)",
      "req.note_placeholder": "जैसे: सील खोलने से पहले बॉक्स के चारों कोने दिखाएँ...",
      "req.open_buyer_view": "खरीदार व्यू खोलें",
      "req.open_sender_test": "टेस्ट के लिए अभी खोलें",
      "req.optional_pin_label": "आने वाले वीडियो पर 6-अंक PIN (वैकल्पिक)",
      "req.recent_empty": "अभी कोई रिक्वेस्ट लिंक नहीं बनाया गया है।",
      "req.recent_title": "हाल की रिक्वेस्ट",
      "req.retention_days_label": "वीडियो कितने दिन रहे?",
      "req.sender_link_hint": "यह लिंक सामने वाले को भेजें ताकि वह लाइव वीडियो बना सके।",
      "req.sender_link_title": "1. भेजने वाले का रिकॉर्डिंग लिंक",
      "req.sensitive_live_warn": "चेतावनी: संवेदनशील शब्द मिले ({words})। कभी भी OTP, पासवर्ड, बैंक, आधार या पैन वीडियो में न माँगें।",
      "req.status.cancelled": "रद्द",
      "req.status.flagged_suspicious": "संदिग्ध दर्ज",
      "req.status.fulfilled": "सबूत मिला",
      "req.status.open": "खुला है",
      "req.steps_label": "सामने वाले को क्या-क्या दिखाना है? (चेकलिस्ट)",
      "req.subtitle": "दो अलग लिंक बनेंगे: पहला वीडियो बनाने वाले के लिए, दूसरा आपकी निजी मंज़ूरी चाबी।",
      "req.title": "लाइव सबूत माँगें",
      "req.waiting_proof": "सामने वाले के लाइव वीडियो का इंतज़ार है।",
      "result.btn_add_folder": "फ़ोल्डर में जोड़ें",
      "result.btn_report_qr": "रिपोर्ट और QR",
      "result.btn_share_pin": "शेयर और PIN",
      "result.btn_zoom": "ज़ूम जाँच",
      "result.delete_proof_btn": "यह सबूत हटाएँ",
      "result.delete_proof_confirm": "क्या यह वीडियो सबूत इस डिवाइस से हमेशा के लिए हटाएँ?",
      "result.edit_title_btn": "नाम बदलें",
      "result.expired_time": "तय दिन पूरे होने के कारण वीडियो फ़ाइल हट गई है, लेकिन इसकी डिजिटल पहचान पर्ची बची हुई है।",
      "result.expired_title": "वीडियो हटा दिया गया — पहचान पर्ची सुरक्षित है",
      "result.expired_views": "देखने की तय गिनती पूरी होने पर वीडियो हट गया है, लेकिन इसकी डिजिटल पहचान पर्ची बची हुई है।",
      "result.match_code": "मैच कोड",
      "result.missing_media": "वीडियो फ़ाइल इस डिवाइस पर उपलब्ध नहीं है।",
      "result.no_edit_note": "लॉक हो चुके वीडियो में कोई एडिट नहीं हो सकता। गलती सुधारने के लिए नया वीडियो बनाएँ।",
      "result.pause": "रोकें",
      "result.play": "चलाएँ",
      "result.proof_deleted_toast": "सबूत हटा दिया गया।",
      "result.replay": "फिर से चलाएँ",
      "result.sealed_stamp": "मोहर लग गई",
      "result.shield_text": "सिर्फ़ देखने का लिंक: कोई परमिशन या लॉगिन नहीं।",
      "result.timeline_title": "वीडियो टाइमलाइन",
      "result.title_saved_toast": "नाम अपडेट हो गया।",
      "retention.days_label": "{days} दिन",
      "retention.dual_rule": "जो पहले ख़त्म हो, वीडियो तब हट जाएगा।",
      "retention.expired_label": "समय/गिनती पूरी — वीडियो हटा",
      "retention.locked_by_request": "माँगने वाले द्वारा तय — भेजने वाला इसे कम नहीं कर सकता।",
      "retention.remaining_days": "{days} दिन बचे हैं",
      "retention.views_count": "{count} बार देखने तक",
      "retention.views_progress": "{used}/{max} बार देखा गया",
      "retention.views_unlimited": "असीमित बार",
      "settings.lang_section": "भाषा चुनें",
      "settings.mode_browser": "मोड: ब्राउज़र लोकल वर्ज़न (सर्वर जुड़ा नहीं)",
      "settings.mode_server": "मोड: लाइव सर्वर जुड़ा है",
      "settings.open_guide": "यह कैसे काम करता है? (5 स्थिति और नियम)",
      "settings.quality_balanced": "संतुलित (बैलेंस्ड)",
      "settings.quality_light": "हल्की (सस्ते फ़ोन / धीमा नेट)",
      "settings.quality_section": "वीडियो क्वालिटी (धीमे नेट के लिए)",
      "settings.reset_btn": "सारा लोकल डेटा साफ़ करें",
      "settings.reset_confirm": "क्या आप वाकई सभी लोकल वीडियो, रिक्वेस्ट और फ़ोल्डर हटाना चाहते हैं? यह वापस नहीं आएगा।",
      "settings.reset_done": "सारा लोकल डेटा साफ़ हो गया।",
      "settings.storage_full": "मेमोरी लगभग भर चुकी है ({percent}%) — नया डेटा सेव होने में दिक्कत हो सकती है",
      "settings.storage_ok": "ठीक है ({percent}% भरी)",
      "settings.storage_section": "फ़ोन मेमोरी स्थिति",
      "settings.storage_unavailable": "केवल अस्थायी मेमोरी मोड (पेज बंद होने पर डेटा हट सकता है)",
      "settings.storage_warning": "जगह कम हो रही है ({percent}% भरी) — पुराने वीडियो हटाएँ",
      "settings.theme_section": "रंग थीम",
      "settings.title": "सेटिंग्स",
      "settings.voice_clips": "रिकॉर्डेड वॉइस क्लिप्स इस्तेमाल करें",
      "settings.voice_earphone": "रिकॉर्डिंग में भी बोलकर बताओ (इयरफ़ोन के साथ)",
      "settings.voice_perm_mute": "वॉइस गाइड हमेशा बंद रखें",
      "settings.voice_section": "वॉइस गाइड सेटिंग्स",
      "settings.voice_speed": "बोलने की गति",
      "settings.voice_speed_normal": "नॉर्मल",
      "settings.voice_speed_slow": "धीरे",
      "share.copy_3line": "3-लाइन मैसेज कॉपी करें",
      "share.copy_link": "लिंक कॉपी करें",
      "share.link_copied": "लिंक कॉपी हो गया!",
      "share.locked_preview_desc": "लॉक रहने पर फ़ोटो, नाम और लंबाई छिपी रहती है।",
      "share.locked_preview_title": "PIN से लॉक LiveSeal वीडियो",
      "share.msg_copied": "3-लाइन मैसेज कॉपी हो गया!",
      "share.msg_folder_locked_line1": "LiveSeal लॉक किया गया केस फ़ोल्डर",
      "share.msg_link_line": "लिंक: {url}",
      "share.msg_locked_line1": "LiveSeal लॉक किया गया सबूत",
      "share.msg_match_line": "मैच कोड: {code}",
      "share.msg_status_line": "स्थिति: {status} • मैच: {code}",
      "share.preview_heading": "लिंक प्रीव्यू (सामने वाले को ऐसा दिखेगा)",
      "share.title": "शेयर और PIN लॉक",
      "status.explain.changed": "इसकी पहचान पर्ची या हिस्सों में गड़बड़ी मिली है। इस पर भरोसा न करें और नया लाइव वीडियो माँगें।",
      "status.explain.decided": "माँगने वाले ने अपना फ़ैसला दर्ज कर दिया है। अब यह बदला नहीं जा सकता; नई जाँच के लिए नया रिक्वेस्ट लिंक बनाएँ।",
      "status.explain.incomplete": "क्लिप 3 सेकंड से कम थी या बीच में रुक गई। इस पर भरोसा न करें — नया वीडियो बनाएँ।",
      "status.explain.live": "रिकॉर्डिंग लगातार हुई और इसमें कोई बदलाव नहीं मिला। आप नीचे वीडियो देख व जाँच सकते हैं।",
      "status.explain.offline": "रिकॉर्डिंग के समय इंटरनेट बंद था, इसलिए लाइव समय की पक्की पुष्टि नहीं हुई। इंटरनेट चालू करके नया वीडियो बनाएँ।",
      "status.headline.changed": "सावधान — इस वीडियो में बदलाव मिला है",
      "status.headline.decided": "इस सबूत पर फ़ैसला लॉक हो चुका है",
      "status.headline.incomplete": "यह वीडियो अधूरा है — मोहर नहीं लगी",
      "status.headline.live": "यह वीडियो अभी लाइव बना है",
      "status.headline.offline": "बिना इंटरनेट बना — समय की पुष्टि नहीं",
      "status.snapshot_stamp.changed": "सावधान: बदलाव मिला वीडियो — इस तस्वीर पर भरोसा न करें",
      "status.snapshot_stamp.decided": "कटी हुई तस्वीर (फ़ैसला लॉक सबूत) — पूरा लिंक खोलकर जाँचें",
      "status.snapshot_stamp.incomplete": "चेतावनी: अधूरा वीडियो (अपुष्ट) — इस तस्वीर पर भरोसा न करें",
      "status.snapshot_stamp.live": "कटी हुई तस्वीर (लाइव सबूत से) — जाँचने के लिए पूरा लिंक खोलें",
      "status.snapshot_stamp.offline": "चेतावनी: बिना इंटरनेट बना वीडियो — समय की पुष्टि नहीं",
      "status.tag.changed": "बदलाव मिला",
      "status.tag.decided": "फ़ैसला लॉक",
      "status.tag.incomplete": "अधूरा",
      "status.tag.live": "असली लाइव",
      "status.tag.offline": "बिना इंटरनेट",
      "step.all_sides": "चारों तरफ़ दिखाएँ",
      "step.final_handover": "अंतिम हैंडओवर",
      "step.label_id": "लेबल / सीरियल नंबर",
      "step.seal_condition": "सील और हालत दिखाएँ",
      "step.working_test": "चालू करके दिखाएँ",
      "sync.failed": "अपलोड रुक गया — दोबारा कोशिश करें",
      "sync.pending": "सिंक बाकी है",
      "sync.synced": "सर्वर से सिंक हो गया",
      "sync.uploading": "अपलोड हो रहा है ({percent}%)...",
      "theme.dark": "गहरा (डार्क)",
      "theme.light": "सफ़ेद (लाइट)",
      "time.period.afternoon": "दोपहर",
      "time.period.evening": "शाम",
      "time.period.morning": "सुबह",
      "time.period.night_am": "रात",
      "time.period.night_pm": "रात",
      "time_source.device_clock": "फ़ोन/ब्राउज़र घड़ी (असली सर्वर UTC समय के लिए बैकएंड ज़रूरी)",
      "time_source.server_utc": "सत्यापित सर्वर UTC घड़ी",
      "timeline.angle": "एंगल बदला",
      "timeline.audio_change": "आवाज़ बदली",
      "timeline.code": "कोड {code}",
      "timeline.code_plain": "कोड",
      "timeline.end": "अंत",
      "timeline.interrupted": "बीच में रुका",
      "timeline.light_change": "लाइट जाँच बदली",
      "timeline.sealed": "मोहर लगी",
      "timeline.start": "शुरू",
      "timeline.step": "स्टेप: {label}",
      "timeline.step_plain": "स्टेप",
      "unit.bytes": "{n} बाइट्स",
      "unit.kb": "{n} KB",
      "unit.mb": "{n} MB",
      "unit.min_sec_word": "{m} मि {s} से",
      "unit.min_short": "मि",
      "unit.sec_short": "से",
      "unit.sec_word": "{n} सेकंड",
      "voice.dlg.buyer_hold_guide": "सिर्फ़ लिंक माँगने वाले के पास यह बटन दिखता है। अगर सब सही हो तो ठीक है बटन 2 सेकंड दबाकर रखें — एक बार दर्ज होने के बाद यह बदलेगा नहीं।",
      "voice.dlg.camera_cancel_confirm": "अगर आप वीडियो छोड़ेंगे, तो यह अधूरा हिस्सा तुरंत मिट जाएगा और कोई सबूत नहीं बनेगा। पक्का हटाना है तो हटाएँ दबाएँ।",
      "voice.dlg.camera_interrupted_return": "पिछली रिकॉर्डिंग बीच में रुक गई थी, इसलिए उस पर मोहर नहीं लगी। पक्का सबूत बनाने के लिए नया वीडियो रिकॉर्ड करें।",
      "voice.dlg.camera_ready_mic_off": "निजी पता या नंबर कागज़ से ढँक लें। अभी आवाज़ बंद है — रिकॉर्डिंग में आवाज़ चाहिए तो पहले आवाज़ चालू करें, फिर गोल बटन दबाएँ।",
      "voice.dlg.camera_ready_mic_ok": "शुरू करने से पहले कोई भी निजी पता, नंबर या आईडी कागज़ से ढँक लें। कैमरा नॉर्मल 1x पर लॉक है और माइक आवाज़ सुन रहा है। तैयार हों तो बीच का गोल बटन दबाएँ और कम से कम 3 सेकंड रिकॉर्ड करें।",
      "voice.dlg.camera_ready_mic_quiet": "शुरू करने से पहले निजी पता या नंबर ढँक लें। अभी माइक से आवाज़ नहीं आ रही — देख लें कि माइक बंद या ढँका तो नहीं है, या शोर वाली जगह के लिए हाथ का इशारा चुनें।",
      "voice.dlg.camera_recording_earphone_step": "अगला स्टेप: {step}",
      "voice.dlg.camera_recording_silent_mode": "रिकॉर्डिंग चालू है — असली आवाज़ साफ़ रखने के लिए गाइड अभी शांत रहेगा।",
      "voice.dlg.cat_docs": "कागज़ात पर कैमरा सीधे ऊपर से रखें ताकि परछाई न पड़े और हर किनारा साफ़ आए। निजी नंबर पहले ढँक लें।",
      "voice.dlg.cat_item": "साफ़ रोशनी में सामान के चारों तरफ़ और ज़रूरी हिस्से धीरे घुमाकर दिखाएँ। तैयार हों तो नीचे से लाइव वीडियो शुरू करें।",
      "voice.dlg.cat_other": "पूरी चीज़ को साफ़ रोशनी में बिना हिलाए दिखाएँ और ज़रूरी हिस्सा पास से कवर करें।",
      "voice.dlg.cat_own_screen": "अगर आपको इसी फ़ोन की स्क्रीन दिखानी है, तो दूसरे फ़ोन या शीशे की ज़रूरत होगी।",
      "voice.dlg.cat_parcel": "कैमरा ऊपर से सीधा रखें, पहले बंद सील और चारों कोने दिखाएँ। बॉक्स दोनों हाथ से घुमाएँ, फ़ोन टेढ़ा न करें।",
      "voice.dlg.cat_room": "कमरे के एक कोने से शुरू करके फ़ोन को धीरे-धीरे चारों दीवारों और फ़र्श की तरफ़ घुमाएँ।",
      "voice.dlg.cat_vehicle": "दिन की साफ़ रोशनी में गाड़ी के चारों तरफ़ धीरे चलकर पूरी बॉडी और नज़दीकी हिस्सा दिखाएँ।",
      "voice.dlg.cat_work": "पूरा हुआ काम या डिलीवरी साफ़ रोशनी में दिखाएँ ताकि सामने वाला तुरंत तसल्ली कर सके।",
      "voice.dlg.folder_detail_guide": "इस फ़ोल्डर में {counts} हैं। किसी भी वीडियो को टैप करके उसकी पूरी जाँच खोलें।",
      "voice.dlg.folder_list_guide": "यहाँ एक सौदे या काम के कई वीडियो एक केस फ़ोल्डर में रख सकते हैं। हर वीडियो का अपना अलग भरोसा स्टेटस बना रहता है।",
      "voice.dlg.guide_sheet_open": "यह गाइड सिर्फ़ समझने के लिए है — असली सबूत नहीं। यहाँ आप पाँचों रंगों का मतलब और ब्राउज़र बनाम सर्वर की सीमा देख सकते हैं।",
      "voice.dlg.home_welcome": "यहाँ से आप ऐसा लाइव वीडियो बना सकते हैं जिसे कोई एडिट न कर सके। पहले नीचे से चुनें कि आप किस चीज़ का सबूत बना रहे हैं — सामान, पार्सल, कमरा, गाड़ी, कागज़ात या कोई काम।",
      "voice.dlg.no_edit_locked_proof": "लॉक हो चुके वीडियो में कोई बदलाव या एडिट नहीं किया जा सकता। गलती ठीक करनी हो तो नया वीडियो बनाएँ।",
      "voice.dlg.pin_gate_guide": "यह जानकारी लॉक है। देखने के लिए 6 अंकों का PIN डालें।",
      "voice.dlg.pin_locked_out": "5 ग़लत कोशिशों के कारण यह अभी लॉक है। कृपया तय समय के बाद दोबारा कोशिश करें।",
      "voice.dlg.request_create_guide": "यहाँ से दो अलग लिंक बनते हैं। पहला लिंक वीडियो बनाने वाले को भेजें — दूसरा निजी चाबी वाला लिंक अपने पास संभालकर रखें, किसी को न भेजें। कोई OTP, आधार या बैंक स्क्रीन कभी न माँगें।",
      "voice.dlg.request_links_ready": "दोनों अलग लिंक तैयार हैं। पहला लिंक सामने वाले को भेजें, और दूसरा निजी चाबी वाला लिंक सिर्फ़ अपने पास रखें।",
      "voice.dlg.request_sensitive_warning": "रुकें! इस रिक्वेस्ट में संवेदनशील जानकारी के शब्द मिले हैं। कभी भी OTP, पासवर्ड, बैंक खाता, आधार या पैन वीडियो में न दिखाएँ और न माँगें।",
      "voice.dlg.result_audit_audio_mid_off": "ध्यान दें — रिकॉर्डिंग के बीच में आवाज़ बंद कर दी गई थी। जाँचते समय इस हिस्से पर ख़ास ध्यान दें।",
      "voice.dlg.result_audit_audio_silent": "ध्यान दें — माइक चालू था, लेकिन वीडियो में लगभग कोई आवाज़ दर्ज नहीं हुई।",
      "voice.dlg.result_audit_light_mid_off": "ध्यान दें — रिकॉर्डिंग के बीच में लाइट जाँच बंद कर दी गई थी।",
      "voice.dlg.result_changed": "सावधान — इस वीडियो में बीच में बदलाव या छेड़छाड़ मिली है। इस पर भरोसा न करें और सामने वाले से नया लाइव वीडियो माँगें।",
      "voice.dlg.result_decided": "इस सबूत पर पहले ही फ़ैसला दर्ज हो चुका है, अब इसे बदला नहीं जा सकता। अगर नई जाँच चाहिए तो नया रिक्वेस्ट लिंक बनाएँ।",
      "voice.dlg.result_device_clock_note": "अभी यह समय फ़ोन की घड़ी से लिया गया है।",
      "voice.dlg.result_incomplete": "यह वीडियो पूरा नहीं बन पाया क्योंकि समय 3 सेकंड से कम था या रिकॉर्डिंग बीच में रुक गई। इस पर भरोसा नहीं कर सकते — कृपया दोबारा कम से कम 3 सेकंड रिकॉर्ड करें।",
      "voice.dlg.result_live": "यह वीडियो अभी लाइव बना है और इसमें कोई बदलाव नहीं मिला। अब आप वीडियो चलाकर देख सकते हैं, या नीचे से शेयर, ज़ूम जाँच और रिपोर्ट बना सकते हैं।",
      "voice.dlg.result_offline": "यह वीडियो बिना इंटरनेट के बना है, इसलिए इसके असली समय की पक्की जाँच नहीं हो सकी। पक्का सबूत बनाने के लिए इंटरनेट चालू करके नया वीडियो बनाएँ।",
      "voice.dlg.settings_open": "यहाँ से आप भाषा, रंग थीम, वॉइस गाइड की गति या हमेशा बंद करने का विकल्प और फ़ोन की मेमोरी स्थिति बदल सकते हैं।",
      "voice.dlg.share_pin_guide": "अगर यह वीडियो निजी है, तो पहले 6 अंकों का PIN लगाकर सेव करें — 5 गलत कोशिशों पर यह 15 मिनट के लिए लॉक हो जाता है। लॉक रहने पर प्रीव्यू में फ़ोटो नहीं दिखती। आगे भेजने के लिए 3-लाइन मैसेज कॉपी करें।",
      "voice.dlg.storage_warning": "फ़ोन की लोकल मेमोरी लगभग भर गई है। नया सबूत सेव करने से पहले कुछ पुराने वीडियो हटा दें।",
      "voice.dlg.tool_check_copy_guide": "यहाँ फ़ोन में सेव पुराना वीडियो चुनकर जाँच सकते हैं कि वह पुरानी पहचान पर्ची से मेल खाता है या नहीं।",
      "voice.dlg.tool_compare_guide": "बीच की लाइन खिसकाकर पहले और बाद का अंतर देखें। ध्यान रखें कि रोशनी या एंगल बदलने से फ़र्क दिख सकता है।",
      "voice.dlg.tool_zoom_guide": "उंगली से खिसकाकर बारीकी से देखें। कटी फ़ोटो सेव करने पर कोने में पूरा फ्रेम और असली स्थिति की चेतावनी साथ छपेगी।",
      "voice.mute_hint_2x": "हमेशा के लिए आवाज़ बंद करनी है? सेटिंग्स खोलें।",
      "voice.pill_perm_off": "गाइड बंद",
      "voice.pill_ready": "वॉइस गाइड",
      "voice.pill_rec_quiet": "रिकॉर्डिंग में शांत",
      "voice.pill_speaking": "गाइड बोल रहा है",
      "voice.pill_step_muted": "इस स्टेप पर चुप",
      "voice.pill_tap_unlock": "आवाज़ चालू करें",
      "voice.replay_btn": "फिर से सुनो",
      "voice.tts_unsupported": "इस डिवाइस पर बोलने की सुविधा नहीं है — ऊपर लिखा निर्देश पढ़ें।",
      "zoom.drag_hint": "खिसकाने के लिए उंगली से ड्रैग करें",
      "zoom.full_view_label": "पूरा फ्रेम",
      "zoom.save_snapshot": "कटी फ़ोटो सेव करें (PNG)",
      "zoom.saved_toast": "ज़ूम फ़ोटो सेव हो गई।",
      "zoom.title": "ज़ूम जाँच"
    },
    "hing": {
      "action.add": "Jodein",
      "action.back": "Waapas",
      "action.cancel": "Radd karein",
      "action.clear": "Saaf karein",
      "action.close": "Band karein",
      "action.confirm": "Pakka karein",
      "action.continue": "Aage badhein",
      "action.copied": "Copy ho gaya",
      "action.copy": "Copy karein",
      "action.delete": "Hatayein",
      "action.done": "Ho gaya",
      "action.off": "Band",
      "action.on": "Chalu",
      "action.open": "Kholein",
      "action.remove": "Hatayein",
      "action.retry": "Dobara koshish karein",
      "action.save": "Save karein",
      "app.loading": "LiveSeal taiyaar ho raha hai...",
      "app.name": "LiveSeal",
      "app.tagline": "Asli live video saboot — bina edit, bina shaq",
      "aria.close_modal": "Window band karein",
      "aria.compare_slider": "Pehle aur baad ki tulna slider",
      "aria.open_guide": "Guide kholein",
      "aria.open_settings": "Settings kholein",
      "aria.pin_keypad": "6-ank PIN keypad",
      "aria.record_shutter": "Live recording shuru ya band karein",
      "aria.video_timeline": "Video timeline",
      "aria.voice_toggle": "Voice Guide chalu ya chup karein",
      "aria.zoom_slider": "Zoom level badlein",
      "audio_audit.fallback_on": "Awaaz chalu thi (browser fallback — asli mic sakriya nahi tha)",
      "audio_audit.gesture_note": "Mook/haath-ishaara mode chuna gaya tha",
      "audio_audit.off": "Awaaz shuru se band thi",
      "audio_audit.recorded": "Awaaz poori recording mein darj hui",
      "audio_audit.silent": "Chetaavni: Mic chalu tha, lekin video lagbhag shaant raha",
      "audio_audit.turned_off_mid": "Chetaavni: Recording ke beech awaaz band ki gayi thi",
      "cam.all_steps_done": "Sabhi step poore ho gaye",
      "cam.audio_off": "Awaaz: Band",
      "cam.audio_on": "Awaaz: Chalu",
      "cam.city_off": "Shehar Anumaan: Band",
      "cam.city_on": "Shehar Anumaan: Chalu (server chahiye)",
      "cam.code_hint": "Yeh 4-ank code bolein ya haath se ishaara karein",
      "cam.code_label": "Code",
      "cam.discard_confirm": "Haan, hatayein",
      "cam.discard_desc": "Agar aap abhi bahar nikalte hain, toh yeh adhoora hissa turant mit jayega aur koi saboot save nahi hoga.",
      "cam.discard_keep": "Recording jaari rakhein",
      "cam.discard_title": "Recording chhod dein?",
      "cam.fallback_notice": "Browser camera uplabdh nahi tha — preview test frame chal raha hai.",
      "cam.front_tag": "Front camera (seedha save hoga)",
      "cam.gesture_mode": "Shor/Mook mode (haath ishaara)",
      "cam.light_off": "Light Janch: Band",
      "cam.light_on": "Light Janch: Chalu",
      "cam.lock_1x": "1x Lock",
      "cam.mark_step": "Step poora hua ({current}/{total})",
      "cam.min_sec_hint": "Kam se kam 3 second record karein",
      "cam.privacy_banner": "Shuru karne se pehle pata, phone number ya ID kaagaz/ungli se dhank dein.",
      "cam.ready_mic_off": "Mic janch: mic band hai",
      "cam.ready_mic_ok": "Mic janch: awaaz sun raha hai",
      "cam.ready_mic_quiet": "Mic janch: abhi koi awaaz nahi aa rahi",
      "cam.ready_mic_unavailable": "Mic uplabdh nahi (demo/mook mode)",
      "cam.rec_badge": "REC",
      "cam.sensitive_modal_desc": "Is request mein samvedansheel shabd mile hain ({words}). Kabhi bhi OTP, password, bank khaata, card, Aadhaar ya PAN video mein na dikhayein.",
      "cam.sensitive_modal_title": "Rukein — samvedansheel jaankari na dikhayein!",
      "cam.settings_locked": "Recording ke dauraan settings band rehti hain.",
      "cam.start_btn": "Record shuru karein",
      "cam.stop_btn": "Rokein aur save karein",
      "cam.suspicious_btn": "Yeh maang galat hai — band karein",
      "cam.suspicious_confirm_desc": "Camera turant band ho jayega aur koi video nahi banega. Yeh maang sandigdh ke roop mein darj ho jayegi.",
      "cam.suspicious_confirm_title": "Sandigdh maang band karein?",
      "cam.switch_camera": "Camera badlein",
      "cat.docs": "Kaagaz",
      "cat.full.docs": "Kaagaz / Dastaavez",
      "cat.full.item": "Koi bhi saaman",
      "cat.full.other": "Anya cheez",
      "cat.full.parcel": "Parcel / Delivery Box",
      "cat.full.room": "Kamra / Jagah",
      "cat.full.vehicle": "Gaadi / Vaahan",
      "cat.full.work": "Kaam / Delivery",
      "cat.item": "Saaman",
      "cat.other": "Anya",
      "cat.own_screen_toggle": "Isi phone ki screen dikhani hai?",
      "cat.parcel": "Parcel",
      "cat.room": "Kamra",
      "cat.tip.docs": "Camera seedhe upar se rakhein taaki parchaayi na pade aur chaaron kinaare saaf dikhein.",
      "cat.tip.item": "Saaf roshni mein chaaron taraf aur zaroori hisse dheere ghumakar dikhayein.",
      "cat.tip.other": "Saaf roshni mein poori cheez aur zaroori detail bina hilaye dikhayein.",
      "cat.tip.own_screen": "Isi phone ki screen dikhane ke liye doosre phone ya sheeshe ki zaroorat hogi.",
      "cat.tip.parcel": "Pehle band seal aur chaaron kone dikhayein. Box haath se ghumayein, phone tedha na karein.",
      "cat.tip.room": "Ek kone se shuru karke chaaron deewaarein aur farsh dheere-dheere dikhayein.",
      "cat.tip.vehicle": "Din ki roshni mein chaaron taraf dheere chalkar poori body aur nazdeeki hissa dikhayein.",
      "cat.tip.work": "Poora hua kaam saaf roshni mein dikhayein taaki saamne wala turant janch sake.",
      "cat.vehicle": "Gaadi",
      "cat.work": "Kaam",
      "check.computing": "Video ki SHA-256 pehchaan nikal rahi hai...",
      "check.file_size": "File Size",
      "check.hash_label": "Video Pehchaan Code (SHA-256)",
      "check.match_found": "Pakka mel mila! Yeh video purani parchi ({code}) se 100% mel khaata hai.",
      "check.match_locked": "Lock ki gayi parchi ({code}) se mel mila. Jaankari dekhne ke liye pehle PIN se kholein.",
      "check.no_match": "Is device ki kisi save parchi se mel nahi mila. Ho sakta hai video badla/compress hua ho ya parchi yahan save na ho.",
      "check.pick_file": "Phone wala video chunein",
      "check.subtitle": "Phone mein download video ko yahan chunkar janchein ki woh purani pehchaan parchi se mel khaata hai ya nahi.",
      "check.title": "Purani Copy Janchein",
      "chunk.missing": "Hissa gaayab",
      "chunk.ok": "Surakshit (koi cut nahi)",
      "chunk.tampered": "Badlaav mila",
      "city.off": "Band (koi location darj nahi)",
      "city.requires_backend": "Anumaanit shehar janch ke liye server connection zaroori hai",
      "compare.after": "Baad mein",
      "compare.before": "Pehle",
      "compare.issue_warning": "Dhyaan dein: Chune gaye video mein se ek adhoora, bina internet ya badlaav wala hai.",
      "compare.light_disclaimer": "Roshni ya camera ka angle badalne se tasveer mein farq dikh sakta hai.",
      "compare.locked_excluded": "PIN-lock video khulne ke baad hi tulna mein dikhte hain.",
      "compare.select_a": "Pehla saboot chunein",
      "compare.select_b": "Doosra saboot chunein",
      "compare.title": "Pehle aur Baad ki Tulna",
      "conn.offline": "Offline",
      "conn.online": "Online",
      "decision.approved": "Sab theek hai",
      "decision.hold_hint": "Pakka karne ke liye button ko 2 second tak dabakar rakhein. Ek baar lock hone ke baad yeh nahi badlega.",
      "decision.hold_progress": "Dabaye rakhein...",
      "decision.locked_summary": "Faisla darj: {outcome} • {time}",
      "decision.need_new_request": "Nayi janch ke liye naya request link banayein.",
      "decision.pending": "Baaki hai",
      "decision.reRecord": "Dobara video maangein",
      "decision.section_title": "Maangne wale ka faisla (niji chaabi)",
      "err.already_decided": "Is saboot par faisla pehle se darj hai.",
      "err.camera_permission_denied": "Camera ya mic ki permission nahi mili. Browser settings mein camera chalu karein.",
      "err.camera_unavailable": "Is device par live camera nahi mil saka.",
      "err.copy_failed": "Copy nahi ho saka — kripya text chunkar khud copy karein.",
      "err.corrupted_state_recovered": "Purana toota data saaf karke app ko surakshit reset kar diya gaya.",
      "err.decision_locked": "Is saboot par faisla pehle hi lock ho chuka hai, ise badla nahi ja sakta.",
      "err.draft_serialize_failed": "Adhoora draft save nahi ho saka.",
      "err.duration_too_short_for_live": "Live mohar ke liye video kam se kam 3 second ka hona zaroori hai.",
      "err.file_read_failed": "Chuni gayi file padhi nahi ja saki. Kripya doosri video file chunein.",
      "err.folder_name_required": "Kripya folder ka naam likhein.",
      "err.folder_normalization_failed": "Case folder nahi ban saka.",
      "err.folder_not_found": "Yeh Case Folder nahi mila.",
      "err.hash_already_sealed": "Pehchaan code pehle se lock hai, ise badla nahi ja sakta.",
      "err.https_backend_url_required": "Server link surakshit https:// se shuru hona chahiye.",
      "err.invalid_buyer_key": "Manzoori dene ke liye maangne wale ki asli niji chaabi zaroori hai.",
      "err.invalid_draft": "Draft data sahi nahi hai.",
      "err.invalid_folder_input": "Folder ki jaankari sahi nahi hai.",
      "err.invalid_hash": "Amaanya pehchaan code.",
      "err.invalid_hashed_pin": "PIN suraksha code amaanya hai. Kripya 6 ankon ka PIN dobara set karein.",
      "err.invalid_id": "Amaanya pehchaan sankhya.",
      "err.invalid_language": "Amaanya bhasha vikalp.",
      "err.invalid_link": "Yeh LiveSeal link sahi nahi ya adhoora hai.",
      "err.invalid_media_input": "Video file data sahi nahi hai.",
      "err.invalid_outcome": "Amaanya faisla vikalp.",
      "err.invalid_patch": "Badlaav ka data sahi nahi hai.",
      "err.invalid_proof_input": "Video saboot ki jaankari adhoori hai.",
      "err.invalid_request_input": "Request ki jaankari sahi nahi hai.",
      "err.invalid_status": "Amaanya sthiti.",
      "err.invalid_target": "Lakshya sahi nahi hai.",
      "err.invalid_theme": "Amaanya theme vikalp.",
      "err.invalid_thumbnail_format": "Thumbnail format supported nahi hai.",
      "err.invalid_ui_ctx": "Screen sthiti amaanya hai.",
      "err.invalid_voice_patch": "Voice setting sahi nahi hai.",
      "err.link_not_found": "Is link ka saboot is device par nahi mila. (Alag phone par sync ke liye Phase 2 server chahiye.)",
      "err.media_clear_failed": "Sabhi video files saaf karne mein dikkat aayi.",
      "err.media_delete_failed": "Video file hatane mein dikkat aayi.",
      "err.media_read_failed": "Save kiya gaya video load nahi ho saka.",
      "err.media_write_aborted": "Video save karne ki prakriya beech mein ruk gayi.",
      "err.media_write_failed": "Video file save nahi ho saki. Kripya jagah khaali karke koshish karein.",
      "err.need_two_proofs_compare": "Tulna ke liye kam se kam 2 unlocked saboot chahiye.",
      "err.no_linked_request": "Yeh video kisi request link se juda nahi hai.",
      "err.non_live_cannot_promote_to_live": "Adhoore ya bina internet bane video ko live nahi banaya ja sakta. Naya video banayein.",
      "err.pin_locked_out": "Kai galat koshishon ke kaaran yeh abhi lock hai. Kripya {time} baad koshish karein.",
      "err.pin_must_be_6_digits": "PIN theek 6 ankon ka hona chahiye (0–9).",
      "err.pin_wrong": "Galat PIN daala gaya hai.",
      "err.proof_normalization_failed": "Saboot taiyaar nahi ho saka.",
      "err.proof_not_found": "Yeh video saboot is device par nahi mila.",
      "err.quota_exceeded": "Phone ki browser memory bhar gayi hai. Kripya purane video hatakar dobara koshish karein.",
      "err.request_cancelled": "Yeh request radd ki ja chuki hai.",
      "err.request_flagged_suspicious": "Yeh request sandigdh darj hone ke kaaran band hai.",
      "err.request_normalization_failed": "Request link nahi ban saka.",
      "err.request_not_found": "Yeh request link nahi mila.",
      "err.request_not_open": "Yeh request ab khula nahi hai.",
      "err.retention_locked_by_request": "Auto-delete samay maangne wale ne lock kiya hai — ise badla nahi ja sakta.",
      "err.serialize_failed": "Data taiyaar karne mein technical dikkat aayi.",
      "err.status_not_live": "Sirf pakke live (hare) video par hi manzoori darj ki ja sakti hai.",
      "err.storage_write_failed": "Data save nahi ho saka. Browser storage permission janchein.",
      "err.tampered_cannot_revert_to_live": "Badlaav mile video ko dobara asli live nahi banaya ja sakta.",
      "err.thumbnail_too_large": "Thumbnail size seema se bada hai.",
      "err.ui_ctx_serialize_failed": "Screen sthiti save nahi ho saki.",
      "err.unknown_error": "Kuch gadbad ho gayi. Kripya dobara koshish karein.",
      "err.use_record_decision": "Faisla darj karne ke liye niji chaabi wala button istemaal karein.",
      "facing.environment": "Peechhe ka camera",
      "facing.fallback_canvas": "Preview fallback camera",
      "facing.user": "Front camera (seedha save)",
      "folder.add_proof_btn": "Saboot jodein",
      "folder.added_toast": "Folder mein jud gaya.",
      "folder.already_in_folder": "Pehle se is folder mein hai",
      "folder.count.changed": "{n} Badlaav",
      "folder.count.decided": "{n} Faisla Lock",
      "folder.count.expired": "{n} Parchi bachi",
      "folder.count.incomplete": "{n} Adhoora",
      "folder.count.live": "{n} Live",
      "folder.count.offline": "{n} Offline",
      "folder.created_toast": "Naya Case Folder ban gaya.",
      "folder.delete_confirm": "Kya yeh folder hatayein? Andar ke video saboot surakshit rahenge, woh delete nahi honge.",
      "folder.deleted_toast": "Folder hat gaya (andar ke saboot surakshit hain).",
      "folder.empty_items": "Is folder mein abhi koi saboot nahi joda gaya hai.",
      "folder.empty_list": "Abhi koi Case Folder nahi hai.",
      "folder.items_count": "{count} saboot",
      "folder.locked_title": "Lock Case Folder",
      "folder.name_label": "Folder ka naam",
      "folder.name_placeholder": "Jaise: December order, Makaan handover...",
      "folder.new_btn": "Naya Folder Banayein",
      "folder.open_folder_btn": "Folder kholein",
      "folder.pick_modal_title": "Case Folder mein jodein",
      "folder.pin_optional": "Folder par 6-ank PIN (optional)",
      "folder.removed_toast": "Folder se hata diya gaya.",
      "folder.share_3line": "Folder 3-line copy",
      "folder.subtitle": "Ek saude ya kaam ke kai video ek jagah rakhein. Har video ka apna alag bharosa status rahega.",
      "folder.title": "Case Folders",
      "folder.two_layer_note": "Folder khulne par bhi andar alag se PIN-lock video apna PIN maangenge.",
      "guide.card_changed_desc": "File ya pehchaan parchi mein badlaav pakda gaya. Sabhi hare badge hat jaate hain — naya live video maangein.",
      "guide.card_changed_title": "Laal — Badlaav Mila",
      "guide.card_decided_desc": "Maangne wale ne apni niji chaabi se faisla lock kar diya hai. Yeh sirf padhne ke liye hai, badla nahi ja sakta.",
      "guide.card_decided_title": "Neela — Faisla Lock",
      "guide.card_incomplete_desc": "Video 3 second se chhota tha ya beech mein call/cancel se ruk gaya. Is par mohar nahi lagti.",
      "guide.card_incomplete_title": "Peela — Adhoora",
      "guide.card_live_desc": "Video live camera se lagaataar bana (kam se kam 3 second, internet chalu) aur koi chhedchhaad nahi mili.",
      "guide.card_live_title": "Hara — Asli Live",
      "guide.card_offline_desc": "Bina internet ke record hua, isliye asli samay ki pushti nahi ho saki. Ise hara badge kabhi nahi milta.",
      "guide.card_offline_title": "Gray — Bina Internet",
      "guide.demo_warning": "Yeh sirf samajhne ke liye hai — asli saboot nahi.",
      "guide.five_status_heading": "5 Sthiti aur Bharose ke Niyam",
      "guide.sample_badge": "Namoona",
      "guide.sample_preview_heading": "Namoona sthiti jhalak (sirf samajhne ke liye)",
      "guide.scope_browser_desc": "Live camera, mic Ready Check, 1x lock, 3 bhashayein, Voice Guide, 2 link request, Case Folders, 6-ank PIN, asli QR, 3-line copy, Zoom aur Tulna, aur purani copy SHA-256 janch.",
      "guide.scope_browser_title": "Abhi aapke phone browser mein chalta hai:",
      "guide.scope_heading": "Browser banaam Live Server (sacchi seema)",
      "guide.scope_server_desc": "Asli internet UTC ghadi, do alag phonen ke beech live link sync, dheeme net par % upload va Retry, network shehar anumaan aur sandigdh maang block.",
      "guide.scope_server_title": "Baad mein chhote server (Phase 2) se judega:",
      "guide.title": "LiveSeal kaise kaam karta hai?",
      "home.category_label": "Aap kis cheez ka saboot bana rahe hain?",
      "home.compare_btn": "Pehle aur baad ki tulna karein",
      "home.compare_need_two": "Tulna karne ke liye kam se kam 2 unlocked video zaroori hain.",
      "home.custom_title_label": "Chhota naam (optional)",
      "home.custom_title_placeholder": "Jaise: Order box, Kiraya kamra...",
      "home.draft_banner_desc": "Adhoori clip par mohar nahi lagti. Kripya naya live video banayein.",
      "home.draft_banner_title": "Pichhli recording beech mein ruk gayi thi",
      "home.draft_dismiss": "Sandesh hatayein",
      "home.guided_steps_label": "Guided step chunein (zyaada se zyaada 5)",
      "home.locked_item_title": "PIN se lock saboot",
      "home.mode_label": "Recording ka tareeka",
      "home.recent_empty": "Abhi koi saboot save nahi hai. Upar se pehla live video banayein.",
      "home.recent_title": "Haal ke saboot",
      "home.start_cta": "Live Video Shuru Karein",
      "home.title": "Naya Live Saboot Banayein",
      "inspect.audio": "Awaaz ki janch",
      "inspect.camera": "Camera",
      "inspect.chunk_row": "Hissa {index} ({start}–{end}) — {state}",
      "inspect.chunks_title": "Video ke hisse (bina cut janch)",
      "inspect.city": "Anumaanit shehar",
      "inspect.decision": "Faisla",
      "inspect.length": "Lambai",
      "inspect.light": "Light ki janch",
      "inspect.receipt_id": "Digital Pehchaan Code",
      "inspect.retention": "Auto-delete niyam",
      "inspect.status": "Sthiti",
      "inspect.time": "Samay",
      "inspect.time_source": "Ghadi ka srot",
      "inspect.title": "Poori Janch Report Dekhein",
      "inspect.voice_guide_note": "Recording mein Voice Guide",
      "inspect.voice_guide_off": "Recording ke samay shaant tha",
      "inspect.voice_guide_on": "Earphone guide chalu tha (video file mein save nahi)",
      "lang.en": "English",
      "lang.hi": "Hindi",
      "lang.hing": "Hinglish",
      "light_audit.off": "Light janch band thi",
      "light_audit.on_browser_only": "Halki light janch chalu rahi (note: browser level par yeh har doosri screen ki nakal rokne ki pakki guarantee nahi de sakti)",
      "light_audit.turned_off_mid": "Chetaavni: Recording ke beech light janch band ki gayi thi",
      "media_state.available": "Video uplabdh",
      "media_state.expired": "Video hata, parchi bachi",
      "media_state.locked": "PIN se lock",
      "media_state.missing": "Video file uplabdh nahi",
      "media_state.receipt_only": "Sirf pehchaan parchi",
      "mode.guided": "Step-by-step (60 sec)",
      "mode.guided_desc": "Har zaroori hissa tay step ke saath record karein.",
      "mode.guided_short": "60s Guided",
      "mode.quick": "Jhatpat (15 sec)",
      "mode.quick_desc": "Seedha chhota live video, bina step list ke.",
      "mode.quick_short": "15s Jhatpat",
      "nav.check": "Janch",
      "nav.folders": "Folders",
      "nav.guide": "Guide",
      "nav.home": "Home",
      "nav.request": "Maangein",
      "nav.settings": "Settings",
      "pin.attempts_left": "Galat PIN. Bachi koshishein: {count}",
      "pin.change_btn": "PIN Badlein",
      "pin.enabled_badge": "PIN lock chalu hai",
      "pin.gate_subtitle": "Dekhne ke liye 6 ankon ka PIN daalein. 5 galat koshishon par yeh 15 minute ke liye lock ho jayega.",
      "pin.gate_title_folder": "Yeh Case Folder PIN se lock hai",
      "pin.gate_title_proof": "Yeh video PIN se lock hai",
      "pin.input_placeholder": "6 ankon ka PIN likhein",
      "pin.lockout_msg": "5 galat koshishein poori huin. Kripya {time} baad dobara koshish karein.",
      "pin.remove_btn": "PIN Hatayein",
      "pin.removed_toast": "PIN lock hata diya gaya.",
      "pin.save_btn": "PIN Save Karein",
      "pin.saved_toast": "6-ank PIN lock lag gaya.",
      "pin.section_title": "6-ank PIN Suraksha",
      "pin.unlock_btn": "Kholein",
      "report.paper_warning": "Sirf kaagaz ya PDF par bharosa na karein — hamesha QR scan karke asli video janchein.",
      "report.preview_url_note": "Yeh browser preview link hai — alag-alag phone par live sync Phase 2 server judne par chalu hoga.",
      "report.print_btn": "Print / PDF Save Karein",
      "report.qr_caption": "Asli video janchne ke liye doosre phone se QR scan karein",
      "report.title": "Report aur QR Parchi",
      "req.add_step_btn": "Step jodein",
      "req.buyer_link_hint": "Ise apne paas sambhaalkar rakhein. Isi se aap 2-second hold karke antim faisla lock kar paayenge.",
      "req.buyer_link_title": "2. Aapki Niji Chaabi Link (kisi ko na bhejein!)",
      "req.create_btn": "2 Alag Link Banayein",
      "req.custom_step_placeholder": "Apna alag step likhein (jaise: warranty card dikhayein)",
      "req.generated_title": "Donon alag link taiyaar hain",
      "req.max_steps_hint": "Zyaada se zyaada 5 step chune ja sakte hain.",
      "req.max_views_label": "Zyaada se zyaada kitni baar dikhe?",
      "req.note_label": "Extra nirdesh (optional)",
      "req.note_placeholder": "Jaise: Seal kholne se pehle box ke chaaron kone dikhayein...",
      "req.open_buyer_view": "Khareedaar view kholein",
      "req.open_sender_test": "Test ke liye abhi kholein",
      "req.optional_pin_label": "Aane wale video par 6-ank PIN (optional)",
      "req.recent_empty": "Abhi koi request link nahi banaya gaya hai.",
      "req.recent_title": "Haal ki requests",
      "req.retention_days_label": "Video kitne din rahe?",
      "req.sender_link_hint": "Yeh link saamne wale ko bhejein taaki woh live video bana sake.",
      "req.sender_link_title": "1. Bhejne wale ka recording link",
      "req.sensitive_live_warn": "Chetaavni: Samvedansheel shabd mile ({words}). Kabhi bhi OTP, password, bank, Aadhaar ya PAN video mein na maangein.",
      "req.status.cancelled": "Radd",
      "req.status.flagged_suspicious": "Sandigdh darj",
      "req.status.fulfilled": "Saboot mila",
      "req.status.open": "Khula hai",
      "req.steps_label": "Saamne wale ko kya-kya dikhana hai? (Checklist)",
      "req.subtitle": "Do alag link banenge: pehla video banane wale ke liye, doosra aapki niji manzoori chaabi.",
      "req.title": "Live Saboot Maangein",
      "req.waiting_proof": "Saamne wale ke live video ka intezaar hai.",
      "result.btn_add_folder": "Folder mein jodein",
      "result.btn_report_qr": "Report aur QR",
      "result.btn_share_pin": "Share aur PIN",
      "result.btn_zoom": "Zoom Janch",
      "result.delete_proof_btn": "Yeh saboot hatayein",
      "result.delete_proof_confirm": "Kya yeh video saboot is device se hamesha ke liye hatayein?",
      "result.edit_title_btn": "Naam badlein",
      "result.expired_time": "Tay din poore hone ke kaaran video file hat gayi hai, lekin iski digital pehchaan parchi bachi hui hai.",
      "result.expired_title": "Video hata diya gaya — pehchaan parchi surakshit hai",
      "result.expired_views": "Dekhne ki tay ginti poori hone par video hat gaya hai, lekin iski digital pehchaan parchi bachi hui hai.",
      "result.match_code": "Match Code",
      "result.missing_media": "Video file is device par uplabdh nahi hai.",
      "result.no_edit_note": "Lock ho chuke video mein koi edit nahi ho sakta. Galti sudhaarne ke liye naya video banayein.",
      "result.pause": "Rokein",
      "result.play": "Chalayein",
      "result.proof_deleted_toast": "Saboot hata diya gaya.",
      "result.replay": "Phir se chalayein",
      "result.sealed_stamp": "MOHAR LAG GAYI",
      "result.shield_text": "Sirf dekhne ka link: koi permission ya login nahi.",
      "result.timeline_title": "Video Timeline",
      "result.title_saved_toast": "Naam update ho gaya.",
      "retention.days_label": "{days} din",
      "retention.dual_rule": "Jo pehle khatam ho, video tab hat jayega.",
      "retention.expired_label": "Samay/ginti poori — video hata",
      "retention.locked_by_request": "Maangne wale dwara tay — bhejne wala ise kam nahi kar sakta.",
      "retention.remaining_days": "{days} din bache hain",
      "retention.views_count": "{count} baar dekhne tak",
      "retention.views_progress": "{used}/{max} baar dekha gaya",
      "retention.views_unlimited": "Aseemit baar",
      "settings.lang_section": "Bhasha chunein",
      "settings.mode_browser": "Mode: Browser local version (server juda nahi)",
      "settings.mode_server": "Mode: Live server juda hai",
      "settings.open_guide": "Yeh kaise kaam karta hai? (5 sthiti aur niyam)",
      "settings.quality_balanced": "Balanced",
      "settings.quality_light": "Halki (budget phone / slow net)",
      "settings.quality_section": "Video quality (dheeme net ke liye)",
      "settings.reset_btn": "Saara local data saaf karein",
      "settings.reset_confirm": "Kya aap waakai sabhi local video, request aur folder hatana chahte hain? Yeh waapas nahi aayega.",
      "settings.reset_done": "Saara local data saaf ho gaya.",
      "settings.storage_full": "Memory lagbhag bhar chuki hai ({percent}%) — naya data save hone mein dikkat ho sakti hai",
      "settings.storage_ok": "Theek hai ({percent}% bhari)",
      "settings.storage_section": "Phone Memory Sthiti",
      "settings.storage_unavailable": "Sirf temporary memory mode (page band hone par data hat sakta hai)",
      "settings.storage_warning": "Jagah kam ho rahi hai ({percent}% bhari) — purane video hatayein",
      "settings.theme_section": "Rang Theme",
      "settings.title": "Settings",
      "settings.voice_clips": "Recorded voice clips istemaal karein",
      "settings.voice_earphone": "Recording mein bhi bolkar batao (earphone ke saath)",
      "settings.voice_perm_mute": "Voice Guide hamesha band rakhein",
      "settings.voice_section": "Voice Guide Settings",
      "settings.voice_speed": "Bolne ki gati",
      "settings.voice_speed_normal": "Normal",
      "settings.voice_speed_slow": "Dheere",
      "share.copy_3line": "3-line message copy karein",
      "share.copy_link": "Link copy karein",
      "share.link_copied": "Link copy ho gaya!",
      "share.locked_preview_desc": "Lock rehne par photo, naam aur lambai chhipi rehti hai.",
      "share.locked_preview_title": "PIN se lock LiveSeal video",
      "share.msg_copied": "3-line message copy ho gaya!",
      "share.msg_folder_locked_line1": "LiveSeal lock kiya gaya Case Folder",
      "share.msg_link_line": "Link: {url}",
      "share.msg_locked_line1": "LiveSeal lock kiya gaya saboot",
      "share.msg_match_line": "Match Code: {code}",
      "share.msg_status_line": "Sthiti: {status} • Match: {code}",
      "share.preview_heading": "Link preview (saamne wale ko aisa dikhega)",
      "share.title": "Share aur PIN Lock",
      "status.explain.changed": "Iski pehchaan parchi ya hisson mein gadbadi mili hai. Is par bharosa na karein aur naya live video maangein.",
      "status.explain.decided": "Maangne wale ne apna faisla darj kar diya hai. Ab yeh badla nahi ja sakta; nayi janch ke liye naya request link banayein.",
      "status.explain.incomplete": "Clip 3 second se kam thi ya beech mein ruk gayi. Is par bharosa na karein — naya video banayein.",
      "status.explain.live": "Recording lagaataar hui aur ismein koi badlaav nahi mila. Aap neeche video dekh va janch sakte hain.",
      "status.explain.offline": "Recording ke samay internet band tha, isliye live samay ki pakki pushti nahi hui. Internet chalu karke naya video banayein.",
      "status.headline.changed": "Saavdhaan — is video mein badlaav mila hai",
      "status.headline.decided": "Is saboot par faisla lock ho chuka hai",
      "status.headline.incomplete": "Yeh video adhoora hai — mohar nahi lagi",
      "status.headline.live": "Yeh video abhi live bana hai",
      "status.headline.offline": "Bina internet bana — samay ki pushti nahi",
      "status.snapshot_stamp.changed": "Saavdhaan: Badlaav mila video — is tasveer par bharosa na karein",
      "status.snapshot_stamp.decided": "Kati hui tasveer (Faisla lock saboot) — poora link kholkar janchein",
      "status.snapshot_stamp.incomplete": "Chetaavni: Adhoora video (apusht) — is tasveer par bharosa na karein",
      "status.snapshot_stamp.live": "Kati hui tasveer (Live saboot se) — janchne ke liye poora link kholein",
      "status.snapshot_stamp.offline": "Chetaavni: Bina internet bana video — samay ki pushti nahi",
      "status.tag.changed": "Badlaav Mila",
      "status.tag.decided": "Faisla Lock",
      "status.tag.incomplete": "Adhoora",
      "status.tag.live": "Asli Live",
      "status.tag.offline": "Bina Internet",
      "step.all_sides": "Chaaron taraf dikhayein",
      "step.final_handover": "Antim handover",
      "step.label_id": "Label / Serial number",
      "step.seal_condition": "Seal aur haalat dikhayein",
      "step.working_test": "Chalu karke dikhayein",
      "sync.failed": "Upload ruk gaya — dobara koshish karein",
      "sync.pending": "Sync baaki hai",
      "sync.synced": "Server se sync ho gaya",
      "sync.uploading": "Upload ho raha hai ({percent}%)...",
      "theme.dark": "Gehra (Dark)",
      "theme.light": "Safed (Light)",
      "time.period.afternoon": "dopahar",
      "time.period.evening": "shaam",
      "time.period.morning": "subah",
      "time.period.night_am": "raat",
      "time.period.night_pm": "raat",
      "time_source.device_clock": "Phone/Browser ghadi (asli server UTC samay ke liye backend zaroori)",
      "time_source.server_utc": "Satyapit server UTC ghadi",
      "timeline.angle": "Angle badla",
      "timeline.audio_change": "Awaaz badli",
      "timeline.code": "Code {code}",
      "timeline.code_plain": "Code",
      "timeline.end": "Ant",
      "timeline.interrupted": "Beech mein ruka",
      "timeline.light_change": "Light janch badli",
      "timeline.sealed": "Mohar lagi",
      "timeline.start": "Shuru",
      "timeline.step": "Step: {label}",
      "timeline.step_plain": "Step",
      "unit.bytes": "{n} B",
      "unit.kb": "{n} KB",
      "unit.mb": "{n} MB",
      "unit.min_sec_word": "{m}m {s}s",
      "unit.min_short": "m",
      "unit.sec_short": "s",
      "unit.sec_word": "{n} second",
      "voice.dlg.buyer_hold_guide": "Sirf link maangne wale ke paas yeh button dikhta hai. Agar sab sahi ho toh Theek Hai button 2 second dabakar rakhein — ek baar darj hone ke baad yeh badlega nahi.",
      "voice.dlg.camera_cancel_confirm": "Agar aap video chhodenge, toh yeh adhoora hissa turant mit jayega aur koi saboot nahi banega. Pakka hatana hai toh hatayein dabayein.",
      "voice.dlg.camera_interrupted_return": "Pichhli recording beech mein ruk gayi thi, isliye us par mohar nahi lagi. Pakka saboot banane ke liye naya video record karein.",
      "voice.dlg.camera_ready_mic_off": "Niji pata ya number kaagaz se dhank lein. Abhi awaaz band hai — recording mein awaaz chahiye toh pehle awaaz chalu karein, phir gol button dabayein.",
      "voice.dlg.camera_ready_mic_ok": "Shuru karne se pehle koi bhi niji pata, number ya ID kaagaz se dhank lein. Camera normal 1x par lock hai aur mic awaaz sun raha hai. Taiyaar hon toh beech ka gol button dabayein aur kam se kam 3 second record karein.",
      "voice.dlg.camera_ready_mic_quiet": "Shuru karne se pehle niji pata ya number dhank lein. Abhi mic se awaaz nahi aa rahi — dekh lein ki mic band ya dhanka toh nahi hai, ya shor wali jagah ke liye haath ka ishaara chunein.",
      "voice.dlg.camera_recording_earphone_step": "Agla step: {step}",
      "voice.dlg.camera_recording_silent_mode": "Recording chalu hai — asli awaaz saaf rakhne ke liye guide abhi shaant rahega.",
      "voice.dlg.cat_docs": "Kaagaz par camera seedhe upar se rakhein taaki parchaayi na pade aur har kinaara saaf aaye. Niji number pehle dhank lein.",
      "voice.dlg.cat_item": "Saaf roshni mein saaman ke chaaron taraf aur zaroori hisse dheere ghumakar dikhayein. Taiyaar hon toh neeche se live video shuru karein.",
      "voice.dlg.cat_other": "Poori cheez ko saaf roshni mein bina hilaye dikhayein aur zaroori hissa paas se cover karein.",
      "voice.dlg.cat_own_screen": "Agar aapko isi phone ki screen dikhani hai, toh doosre phone ya sheeshe ki zaroorat hogi.",
      "voice.dlg.cat_parcel": "Camera upar se seedha rakhein, pehle band seal aur chaaron kone dikhayein. Box donon haath se ghumayein, phone tedha na karein.",
      "voice.dlg.cat_room": "Kamre ke ek kone se shuru karke phone ko dheere-dheere chaaron deewaaron aur farsh ki taraf ghumayein.",
      "voice.dlg.cat_vehicle": "Din ki saaf roshni mein gaadi ke chaaron taraf dheere chalkar poori body aur nazdeeki hissa dikhayein.",
      "voice.dlg.cat_work": "Poora hua kaam ya delivery saaf roshni mein dikhayein taaki saamne wala turant tasalli kar sake.",
      "voice.dlg.folder_detail_guide": "Is folder mein {counts} hain. Kisi bhi video ko tap karke uski poori janch kholein.",
      "voice.dlg.folder_list_guide": "Yahan ek saude ya kaam ke kai video ek Case Folder mein rakh sakte hain. Har video ka apna alag bharosa status bana rehta hai.",
      "voice.dlg.guide_sheet_open": "Yeh guide sirf samajhne ke liye hai — asli saboot nahi. Yahan aap paanchon rangon ka matlab aur browser banaam server ki seema dekh sakte hain.",
      "voice.dlg.home_welcome": "Yahan se aap aisa live video bana sakte hain jise koi edit na kar sake. Pehle neeche se chunein ki aap kis cheez ka saboot bana rahe hain — saaman, parcel, kamra, gaadi, kaagaz ya koi kaam.",
      "voice.dlg.no_edit_locked_proof": "Lock ho chuke video mein koi badlaav ya edit nahi kiya ja sakta. Galti theek karni ho toh naya video banayein.",
      "voice.dlg.pin_gate_guide": "Yeh jaankari lock hai. Dekhne ke liye 6 ankon ka PIN daalein.",
      "voice.dlg.pin_locked_out": "5 galat koshishon ke kaaran yeh abhi lock hai. Kripya tay samay ke baad dobara koshish karein.",
      "voice.dlg.request_create_guide": "Yahan se do alag link bante hain. Pehla link video banane wale ko bhejein — doosra niji chaabi wala link apne paas sambhaalkar rakhein, kisi ko na bhejein. Koi OTP, Aadhaar ya bank screen kabhi na maangein.",
      "voice.dlg.request_links_ready": "Donon alag link taiyaar hain. Pehla link saamne wale ko bhejein, aur doosra niji chaabi wala link sirf apne paas rakhein.",
      "voice.dlg.request_sensitive_warning": "Rukein! Is request mein samvedansheel jaankari ke shabd mile hain. Kabhi bhi OTP, password, bank khaata, Aadhaar ya PAN video mein na dikhayein aur na maangein.",
      "voice.dlg.result_audit_audio_mid_off": "Dhyaan dein — recording ke beech mein awaaz band kar di gayi thi. Janchte samay is hisse par khaas dhyaan dein.",
      "voice.dlg.result_audit_audio_silent": "Dhyaan dein — mic chalu tha, lekin video mein lagbhag koi awaaz darj nahi hui.",
      "voice.dlg.result_audit_light_mid_off": "Dhyaan dein — recording ke beech mein light janch band kar di gayi thi.",
      "voice.dlg.result_changed": "Saavdhaan — is video mein beech mein badlaav ya chhedchhaad mili hai. Is par bharosa na karein aur saamne wale se naya live video maangein.",
      "voice.dlg.result_decided": "Is saboot par pehle hi faisla darj ho chuka hai, ab ise badla nahi ja sakta. Agar nayi janch chahiye toh naya request link banayein.",
      "voice.dlg.result_device_clock_note": "Abhi yeh samay phone ki ghadi se liya gaya hai.",
      "voice.dlg.result_incomplete": "Yeh video poora nahi ban paaya kyunki samay 3 second se kam tha ya recording beech mein ruk gayi. Is par bharosa nahi kar sakte — kripya dobara kam se kam 3 second record karein.",
      "voice.dlg.result_live": "Yeh video abhi live bana hai aur ismein koi badlaav nahi mila. Ab aap video chalakar dekh sakte hain, ya neeche se share, zoom janch aur report bana sakte hain.",
      "voice.dlg.result_offline": "Yeh video bina internet ke bana hai, isliye iske asli samay ki pakki janch nahi ho saki. Pakka saboot banane ke liye internet chalu karke naya video banayein.",
      "voice.dlg.settings_open": "Yahan se aap bhasha, rang theme, Voice Guide ki gati ya hamesha band karne ka vikalp aur phone ki memory sthiti badal sakte hain.",
      "voice.dlg.share_pin_guide": "Agar yeh video niji hai, toh pehle 6 ankon ka PIN lagakar save karein — 5 galat koshishon par yeh 15 minute ke liye lock ho jata hai. Lock rehne par preview mein photo nahi dikhti. Aage bhejne ke liye 3-line message copy karein.",
      "voice.dlg.storage_warning": "Phone ki local memory lagbhag bhar gayi hai. Naya saboot save karne se pehle kuch purane video hata dein.",
      "voice.dlg.tool_check_copy_guide": "Yahan phone mein save purana video chunkar janch sakte hain ki woh purani pehchaan parchi se mel khaata hai ya nahi.",
      "voice.dlg.tool_compare_guide": "Beech ki line khiskakar pehle aur baad ka antar dekhein. Dhyaan rakhein ki roshni ya angle badalne se farq dikh sakta hai.",
      "voice.dlg.tool_zoom_guide": "Ungli se khiskakar baareeki se dekhein. Kati photo save karne par kone mein poora frame aur asli sthiti ki chetaavni saath chhapegi.",
      "voice.mute_hint_2x": "Hamesha ke liye awaaz band karni hai? Settings kholein.",
      "voice.pill_perm_off": "Guide Band",
      "voice.pill_ready": "Voice Guide",
      "voice.pill_rec_quiet": "Recording mein shaant",
      "voice.pill_speaking": "Guide bol raha hai",
      "voice.pill_step_muted": "Is step par chup",
      "voice.pill_tap_unlock": "Awaaz chalu karein",
      "voice.replay_btn": "Phir se suno",
      "voice.tts_unsupported": "Is device par bolne ki suvidha nahi hai — upar likha nirdesh padhein.",
      "zoom.drag_hint": "Khiskane ke liye ungli se drag karein",
      "zoom.full_view_label": "Poora Frame",
      "zoom.save_snapshot": "Kati Photo Save Karein (PNG)",
      "zoom.saved_toast": "Zoom photo save ho gayi.",
      "zoom.title": "Zoom Janch"
    },
    "en": {
      "action.add": "Add",
      "action.back": "Back",
      "action.cancel": "Cancel",
      "action.clear": "Clear",
      "action.close": "Close",
      "action.confirm": "Confirm",
      "action.continue": "Continue",
      "action.copied": "Copied",
      "action.copy": "Copy",
      "action.delete": "Delete",
      "action.done": "Done",
      "action.off": "Off",
      "action.on": "On",
      "action.open": "Open",
      "action.remove": "Remove",
      "action.retry": "Retry",
      "action.save": "Save",
      "app.loading": "Starting LiveSeal...",
      "app.name": "LiveSeal",
      "app.tagline": "Tamper-evident live video proof — unedited and clear",
      "aria.close_modal": "Close dialog",
      "aria.compare_slider": "Before and after comparison slider",
      "aria.open_guide": "Open Guide",
      "aria.open_settings": "Open Settings",
      "aria.pin_keypad": "6-digit PIN keypad",
      "aria.record_shutter": "Start or stop live recording",
      "aria.video_timeline": "Video timeline",
      "aria.voice_toggle": "Toggle Voice Guide",
      "aria.zoom_slider": "Adjust zoom level",
      "audio_audit.fallback_on": "Audio toggle On (browser fallback — real mic inactive)",
      "audio_audit.gesture_note": "Silent/hand-gesture mode used",
      "audio_audit.off": "Audio was Off from start",
      "audio_audit.recorded": "Audio recorded continuously",
      "audio_audit.silent": "Warning: Audio was On, but recording was mostly silent",
      "audio_audit.turned_off_mid": "Warning: Audio was turned Off mid-recording",
      "cam.all_steps_done": "All steps completed",
      "cam.audio_off": "Audio: Off",
      "cam.audio_on": "Audio: On",
      "cam.city_off": "City Estimate: Off",
      "cam.city_on": "City Estimate: On (needs server)",
      "cam.code_hint": "Speak this 4-digit code or show a clear hand gesture",
      "cam.code_label": "Code",
      "cam.discard_confirm": "Yes, discard",
      "cam.discard_desc": "Leaving now deletes this draft immediately and saves nothing.",
      "cam.discard_keep": "Keep recording",
      "cam.discard_title": "Discard recording?",
      "cam.fallback_notice": "Browser camera unavailable — running preview fallback frame.",
      "cam.front_tag": "Front camera (saved unmirrored)",
      "cam.gesture_mode": "Noisy/Silent mode (hand gesture)",
      "cam.light_off": "Light Check: Off",
      "cam.light_on": "Light Check: On",
      "cam.lock_1x": "1x Lock",
      "cam.mark_step": "Mark step done ({current}/{total})",
      "cam.min_sec_hint": "Record at least 3 seconds",
      "cam.privacy_banner": "Cover any address, phone number, or ID with paper or your finger before recording.",
      "cam.ready_mic_off": "Ready Check: microphone is Off",
      "cam.ready_mic_ok": "Ready Check: mic listening",
      "cam.ready_mic_quiet": "Ready Check: no sound detected yet",
      "cam.ready_mic_unavailable": "Mic unavailable (fallback/silent mode)",
      "cam.rec_badge": "REC",
      "cam.sensitive_modal_desc": "This request mentions sensitive terms ({words}). Never show OTPs, passwords, bank accounts, cards, Aadhaar, or PAN on video.",
      "cam.sensitive_modal_title": "Stop — do not show sensitive information!",
      "cam.settings_locked": "Settings are locked while recording.",
      "cam.start_btn": "Start recording",
      "cam.stop_btn": "Stop & save",
      "cam.suspicious_btn": "This request looks suspicious — Close",
      "cam.suspicious_confirm_desc": "Camera stops immediately and no video will be recorded. This request will be flagged locally.",
      "cam.suspicious_confirm_title": "Close suspicious request?",
      "cam.switch_camera": "Switch camera",
      "cat.docs": "Documents",
      "cat.full.docs": "Documents / Papers",
      "cat.full.item": "General Item",
      "cat.full.other": "Other",
      "cat.full.parcel": "Parcel / Delivery Box",
      "cat.full.room": "Room / Space",
      "cat.full.vehicle": "Vehicle",
      "cat.full.work": "Work / Handover",
      "cat.item": "Item",
      "cat.other": "Other",
      "cat.own_screen_toggle": "Filming this phone's own screen?",
      "cat.parcel": "Parcel",
      "cat.room": "Room",
      "cat.tip.docs": "Hold the camera straight overhead to avoid shadows and keep all edges visible.",
      "cat.tip.item": "Show all sides clearly in good light, turning the item slowly.",
      "cat.tip.other": "Keep the camera steady in good light and show the full subject clearly.",
      "cat.tip.own_screen": "To film this phone's own screen, you will need a second phone or a mirror.",
      "cat.tip.parcel": "Show the closed seal and all corners first. Turn the box by hand instead of tilting the phone.",
      "cat.tip.room": "Start from one corner and pan slowly across all walls and the floor.",
      "cat.tip.vehicle": "Walk slowly around in daylight to capture the full exterior and close-ups.",
      "cat.tip.work": "Show the completed work clearly in good light so the viewer can verify it.",
      "cat.vehicle": "Vehicle",
      "cat.work": "Work",
      "check.computing": "Computing SHA-256 fingerprint...",
      "check.file_size": "File Size",
      "check.hash_label": "Video Fingerprint (SHA-256)",
      "check.match_found": "Exact match! This file matches saved receipt ({code}) 100%.",
      "check.match_locked": "Matched a PIN-locked receipt ({code}). Unlock with PIN to view details.",
      "check.no_match": "No matching receipt saved on this device. The file may have been edited, re-compressed, or recorded elsewhere.",
      "check.pick_file": "Choose Video File",
      "check.subtitle": "Select a downloaded video from your phone to check whether it matches a saved receipt.",
      "check.title": "Check Old Copy",
      "chunk.missing": "Missing segment",
      "chunk.ok": "No cuts detected",
      "chunk.tampered": "Tampered",
      "city.off": "Off (no location recorded)",
      "city.requires_backend": "Network city lookup requires live backend server",
      "compare.after": "After",
      "compare.before": "Before",
      "compare.issue_warning": "Caution: One of the selected proofs is incomplete, offline, or tampered.",
      "compare.light_disclaimer": "Changes in lighting or camera angle can look like differences.",
      "compare.locked_excluded": "PIN-locked proofs appear in Compare only after being unlocked.",
      "compare.select_a": "Select Proof A",
      "compare.select_b": "Select Proof B",
      "compare.title": "Before & After Compare",
      "conn.offline": "Offline",
      "conn.online": "Online",
      "decision.approved": "Looks Good",
      "decision.hold_hint": "Press and hold for 2 seconds to confirm. Once locked, this decision cannot be changed.",
      "decision.hold_progress": "Keep holding...",
      "decision.locked_summary": "Decision recorded: {outcome} • {time}",
      "decision.need_new_request": "Create a new Request Link if you need another check.",
      "decision.pending": "Pending",
      "decision.reRecord": "Ask to Record Again",
      "decision.section_title": "Requester Decision (Private Key)",
      "err.already_decided": "A decision has already been recorded for this proof.",
      "err.camera_permission_denied": "Camera or microphone permission denied. Enable access in browser settings.",
      "err.camera_unavailable": "Live camera is not available on this device.",
      "err.copy_failed": "Could not copy automatically — please select and copy manually.",
      "err.corrupted_state_recovered": "Recovered safely from corrupted local storage data.",
      "err.decision_locked": "Decision is already permanently locked and cannot be changed.",
      "err.draft_serialize_failed": "Could not save draft.",
      "err.duration_too_short_for_live": "Video must be at least 3 seconds long to be sealed Live.",
      "err.file_read_failed": "Could not read the selected file. Please choose another video.",
      "err.folder_name_required": "Please enter a folder name.",
      "err.folder_normalization_failed": "Could not create case folder.",
      "err.folder_not_found": "Case folder not found.",
      "err.hash_already_sealed": "Verification hash is already sealed and cannot be overwritten.",
      "err.https_backend_url_required": "Backend URL must start with secure https://.",
      "err.invalid_buyer_key": "A valid private buyer key is required to record a decision.",
      "err.invalid_draft": "Invalid draft data.",
      "err.invalid_folder_input": "Invalid folder details.",
      "err.invalid_hash": "Invalid verification hash.",
      "err.invalid_hashed_pin": "Invalid PIN security record. Please set a 6-digit PIN again.",
      "err.invalid_id": "Invalid identifier.",
      "err.invalid_language": "Unsupported language.",
      "err.invalid_link": "This LiveSeal link is invalid or incomplete.",
      "err.invalid_media_input": "Invalid video media input.",
      "err.invalid_outcome": "Invalid decision choice.",
      "err.invalid_patch": "Invalid update payload.",
      "err.invalid_proof_input": "Incomplete proof data.",
      "err.invalid_request_input": "Invalid request details.",
      "err.invalid_status": "Invalid status.",
      "err.invalid_target": "Invalid target.",
      "err.invalid_theme": "Unsupported theme.",
      "err.invalid_thumbnail_format": "Unsupported thumbnail format.",
      "err.invalid_ui_ctx": "Invalid UI state.",
      "err.invalid_voice_patch": "Invalid voice settings.",
      "err.link_not_found": "No proof found locally for this link. (Cross-device sync requires Stage 2 server.)",
      "err.media_clear_failed": "Could not clear all video files.",
      "err.media_delete_failed": "Could not delete local video file.",
      "err.media_read_failed": "Could not load saved video file.",
      "err.media_write_aborted": "Saving the video was interrupted.",
      "err.media_write_failed": "Could not save video file locally. Free up storage and retry.",
      "err.need_two_proofs_compare": "At least 2 unlocked proofs are needed to compare.",
      "err.no_linked_request": "This proof is not linked to a Request Link.",
      "err.non_live_cannot_promote_to_live": "Incomplete or offline recordings cannot be promoted to Live. Record a new video.",
      "err.pin_locked_out": "Temporarily locked due to wrong attempts. Try again in {time}.",
      "err.pin_must_be_6_digits": "PIN must be exactly 6 digits (0–9).",
      "err.pin_wrong": "Incorrect PIN entered.",
      "err.proof_normalization_failed": "Could not validate proof record.",
      "err.proof_not_found": "Proof not found on this device.",
      "err.quota_exceeded": "Browser storage is full. Delete older proofs and try again.",
      "err.request_cancelled": "This request has been cancelled.",
      "err.request_flagged_suspicious": "This request was flagged suspicious and is closed.",
      "err.request_normalization_failed": "Could not create request link.",
      "err.request_not_found": "Request link not found.",
      "err.request_not_open": "This request is no longer open.",
      "err.retention_locked_by_request": "Retention duration is locked by the requester and cannot be shortened.",
      "err.serialize_failed": "Technical error preparing data to save.",
      "err.status_not_live": "Decisions can only be recorded on verified Live proofs.",
      "err.storage_write_failed": "Could not save data. Check browser storage permissions.",
      "err.tampered_cannot_revert_to_live": "A tampered proof cannot be reverted to Live status.",
      "err.thumbnail_too_large": "Thumbnail exceeds safe size limit.",
      "err.ui_ctx_serialize_failed": "Could not save UI state.",
      "err.unknown_error": "Something went wrong. Please try again.",
      "err.use_record_decision": "Use the private buyer key decision action to lock a decision.",
      "facing.environment": "Rear camera",
      "facing.fallback_canvas": "Preview fallback camera",
      "facing.user": "Front camera (unmirrored)",
      "folder.add_proof_btn": "Add Proof",
      "folder.added_toast": "Added to folder.",
      "folder.already_in_folder": "Already in this folder",
      "folder.count.changed": "{n} Changed",
      "folder.count.decided": "{n} Decided",
      "folder.count.expired": "{n} Expired",
      "folder.count.incomplete": "{n} Incomplete",
      "folder.count.live": "{n} Live",
      "folder.count.offline": "{n} Offline",
      "folder.created_toast": "Case folder created.",
      "folder.delete_confirm": "Delete this folder? Proofs inside will NOT be deleted.",
      "folder.deleted_toast": "Folder deleted (proofs inside are safe).",
      "folder.empty_items": "No proofs added to this folder yet.",
      "folder.empty_list": "No case folders yet.",
      "folder.items_count": "{count} proofs",
      "folder.locked_title": "Locked Case Folder",
      "folder.name_label": "Folder name",
      "folder.name_placeholder": "e.g., December order, Flat handover...",
      "folder.new_btn": "New Folder",
      "folder.open_folder_btn": "Open folder",
      "folder.pick_modal_title": "Add to Case Folder",
      "folder.pin_optional": "Optional 6-digit folder PIN",
      "folder.removed_toast": "Removed from folder.",
      "folder.share_3line": "Copy 3-Line Folder Summary",
      "folder.subtitle": "Group multiple proofs from one deal together. Each proof keeps its own independent status.",
      "folder.title": "Case Folders",
      "folder.two_layer_note": "Even after unlocking the folder, individually PIN-locked proofs still require their own PIN.",
      "guide.card_changed_desc": "Tampering or hash mismatch detected. All trust badges are stripped — request a new video.",
      "guide.card_changed_title": "Red — Changed",
      "guide.card_decided_desc": "The requester locked a final decision using their private key. Read-only and permanent.",
      "guide.card_decided_title": "Blue — Decided",
      "guide.card_incomplete_desc": "Clip was shorter than 3 seconds or interrupted. Never receives a sealed stamp.",
      "guide.card_incomplete_title": "Amber — Incomplete",
      "guide.card_live_desc": "Recorded continuously via live camera (3s+ while online) with intact verification checks.",
      "guide.card_live_title": "Green — Live",
      "guide.card_offline_desc": "Captured without internet so live time cannot be confirmed. Never receives a green badge.",
      "guide.card_offline_title": "Gray — Offline",
      "guide.demo_warning": "For understanding only — NOT real proof.",
      "guide.five_status_heading": "5 Statuses & Trust Rules",
      "guide.sample_badge": "Sample",
      "guide.sample_preview_heading": "Sample Status Preview (For Learning Only)",
      "guide.scope_browser_desc": "Live camera, mic Ready Check, 1x lock, 3 languages, Voice Guide, 2-link requests, Case Folders, 6-digit PIN, scannable QR, 3-line share copy, Zoom & Compare, and SHA-256 copy verification.",
      "guide.scope_browser_title": "Runs live in your browser now:",
      "guide.scope_heading": "Browser Build vs Live Server (Honest Scope)",
      "guide.scope_server_desc": "Verified server UTC clock, cross-device live link sync, slow-network % upload with retry, network city lookup, and abusive request blocking.",
      "guide.scope_server_title": "Activated later with Stage 2 backend:",
      "guide.title": "How LiveSeal Works",
      "home.category_label": "What are you recording proof for?",
      "home.compare_btn": "Compare Before & After",
      "home.compare_need_two": "At least 2 unlocked proofs are needed to compare.",
      "home.custom_title_label": "Short title (optional)",
      "home.custom_title_placeholder": "e.g., Order box, Rental room...",
      "home.draft_banner_desc": "Interrupted clips are not sealed. Please record a fresh live video.",
      "home.draft_banner_title": "Previous recording was interrupted",
      "home.draft_dismiss": "Dismiss",
      "home.guided_steps_label": "Choose guided steps (up to 5)",
      "home.locked_item_title": "PIN-locked proof",
      "home.mode_label": "Recording mode",
      "home.recent_empty": "No proofs saved yet. Record your first live video above.",
      "home.recent_title": "Recent Proofs",
      "home.start_cta": "Start Live Proof",
      "home.title": "Create Live Proof",
      "inspect.audio": "Audio Check",
      "inspect.camera": "Camera",
      "inspect.chunk_row": "Part {index} ({start}–{end}) — {state}",
      "inspect.chunks_title": "Video Segments (Continuity Check)",
      "inspect.city": "City Estimate",
      "inspect.decision": "Decision",
      "inspect.length": "Length",
      "inspect.light": "Light Check",
      "inspect.receipt_id": "Receipt Code ID",
      "inspect.retention": "Auto-delete Rule",
      "inspect.status": "Status",
      "inspect.time": "Time",
      "inspect.time_source": "Clock Source",
      "inspect.title": "Inspection Details",
      "inspect.voice_guide_note": "Voice Guide during capture",
      "inspect.voice_guide_off": "Silent during recording",
      "inspect.voice_guide_on": "Earphone guide was active (not saved inside video file)",
      "lang.en": "English",
      "lang.hi": "Hindi",
      "lang.hing": "Hinglish",
      "light_audit.off": "Light Check was Off",
      "light_audit.on_browser_only": "Soft Light Check stayed On (note: browser tint check cannot guarantee blocking all second-screen replays)",
      "light_audit.turned_off_mid": "Warning: Light Check was turned Off mid-recording",
      "media_state.available": "Video available",
      "media_state.expired": "Video expired, receipt kept",
      "media_state.locked": "PIN locked",
      "media_state.missing": "Video file missing",
      "media_state.receipt_only": "Receipt only",
      "mode.guided": "Step-by-step (60s)",
      "mode.guided_desc": "Record each required check step by step.",
      "mode.guided_short": "60s Guided",
      "mode.quick": "Quick (15s)",
      "mode.quick_desc": "Direct short live clip without checklist steps.",
      "mode.quick_short": "15s Quick",
      "nav.check": "Check",
      "nav.folders": "Folders",
      "nav.guide": "Guide",
      "nav.home": "Home",
      "nav.request": "Request",
      "nav.settings": "Settings",
      "pin.attempts_left": "Wrong PIN. Attempts left: {count}",
      "pin.change_btn": "Change PIN",
      "pin.enabled_badge": "PIN lock is active",
      "pin.gate_subtitle": "Enter the 6-digit PIN to view. 5 wrong attempts trigger a 15-minute lockout.",
      "pin.gate_title_folder": "This Case Folder is PIN-locked",
      "pin.gate_title_proof": "This proof is PIN-locked",
      "pin.input_placeholder": "Enter 6-digit PIN",
      "pin.lockout_msg": "Too many wrong attempts. Try again in {time}.",
      "pin.remove_btn": "Remove PIN",
      "pin.removed_toast": "PIN lock removed.",
      "pin.save_btn": "Save PIN",
      "pin.saved_toast": "6-digit PIN lock saved.",
      "pin.section_title": "6-Digit PIN Lock",
      "pin.unlock_btn": "Unlock",
      "report.paper_warning": "Do not rely only on paper or PDF — always scan the QR to inspect the original video.",
      "report.preview_url_note": "Browser preview link — cross-device live link sync activates once the Stage 2 server is connected.",
      "report.print_btn": "Print / Save PDF",
      "report.qr_caption": "Scan QR with another phone to inspect the original video",
      "report.title": "Report & QR Receipt",
      "req.add_step_btn": "Add step",
      "req.buyer_link_hint": "Keep this private. Only this link unlocks the 2-second hold approval buttons.",
      "req.buyer_link_title": "2. Your Private Buyer Key Link (Keep Private!)",
      "req.create_btn": "Create 2 Separate Links",
      "req.custom_step_placeholder": "Add a custom step (e.g., Show warranty card)",
      "req.generated_title": "Both Separate Links Ready",
      "req.max_steps_hint": "Up to 5 steps can be selected.",
      "req.max_views_label": "Maximum views",
      "req.note_label": "Custom instructions (optional)",
      "req.note_placeholder": "e.g., Show all four box corners before breaking the seal...",
      "req.open_buyer_view": "Open Buyer View",
      "req.open_sender_test": "Open Now to Test",
      "req.optional_pin_label": "Optional 6-digit PIN for incoming proof",
      "req.recent_empty": "No proof requests created yet.",
      "req.recent_title": "Recent Requests",
      "req.retention_days_label": "Keep video for",
      "req.sender_link_hint": "Send this link to the person recording the proof.",
      "req.sender_link_title": "1. Sender Recording Link",
      "req.sensitive_live_warn": "Warning: Sensitive words detected ({words}). Never request OTPs, passwords, bank details, Aadhaar, or PAN.",
      "req.status.cancelled": "Cancelled",
      "req.status.flagged_suspicious": "Flagged Suspicious",
      "req.status.fulfilled": "Fulfilled",
      "req.status.open": "Open",
      "req.steps_label": "What should the sender show? (Checklist)",
      "req.subtitle": "Creates 2 separate links: one for the sender to record, and a private key link for your decision.",
      "req.title": "Request Live Proof",
      "req.waiting_proof": "Waiting for the sender to record live proof.",
      "result.btn_add_folder": "Add to Folder",
      "result.btn_report_qr": "Report & QR",
      "result.btn_share_pin": "Share & PIN",
      "result.btn_zoom": "Zoom Check",
      "result.delete_proof_btn": "Delete proof",
      "result.delete_proof_confirm": "Permanently delete this proof from this device?",
      "result.edit_title_btn": "Rename",
      "result.expired_time": "The video expired after its scheduled days, while the lightweight receipt remains intact.",
      "result.expired_title": "Video removed — verification receipt preserved",
      "result.expired_views": "The video reached its view limit and was removed, while the verification receipt remains.",
      "result.match_code": "Match Code",
      "result.missing_media": "Video file is not available on this device.",
      "result.no_edit_note": "Sealed videos cannot be edited. Record a new video if something needs correction.",
      "result.pause": "Pause",
      "result.play": "Play",
      "result.proof_deleted_toast": "Proof deleted.",
      "result.replay": "Replay",
      "result.sealed_stamp": "SEALED",
      "result.shield_text": "View-only link: no permissions or login required.",
      "result.timeline_title": "Video Timeline",
      "result.title_saved_toast": "Title updated.",
      "retention.days_label": "{days} days",
      "retention.dual_rule": "Whichever finishes first removes the video.",
      "retention.expired_label": "Expired — video removed",
      "retention.locked_by_request": "Set by requester — sender cannot shorten this.",
      "retention.remaining_days": "{days} days left",
      "retention.views_count": "Up to {count} views",
      "retention.views_progress": "{used}/{max} views used",
      "retention.views_unlimited": "Unlimited views",
      "settings.lang_section": "Language",
      "settings.mode_browser": "Mode: Browser local build (no server connected)",
      "settings.mode_server": "Mode: Live server connected",
      "settings.open_guide": "How LiveSeal works (5 statuses & rules)",
      "settings.quality_balanced": "Balanced",
      "settings.quality_light": "Light (budget phones / slow net)",
      "settings.quality_section": "Video quality (for slow connections)",
      "settings.reset_btn": "Reset All Local Data",
      "settings.reset_confirm": "Permanently delete all local proofs, requests, and folders? This cannot be undone.",
      "settings.reset_done": "All local data cleared.",
      "settings.storage_full": "Storage nearly full ({percent}%) — new saves may fail",
      "settings.storage_ok": "Healthy ({percent}% used)",
      "settings.storage_section": "Local Storage Health",
      "settings.storage_unavailable": "Memory-only mode (data clears when tab closes)",
      "settings.storage_warning": "Getting full ({percent}% used) — remove old proofs",
      "settings.theme_section": "Appearance",
      "settings.title": "Settings",
      "settings.voice_clips": "Use pre-recorded voice clips when available",
      "settings.voice_earphone": "Speak steps during recording (use earphones)",
      "settings.voice_perm_mute": "Keep Voice Guide permanently off",
      "settings.voice_section": "Voice Guide Settings",
      "settings.voice_speed": "Speaking speed",
      "settings.voice_speed_normal": "Normal",
      "settings.voice_speed_slow": "Slow",
      "share.copy_3line": "Copy 3-Line Message",
      "share.copy_link": "Copy Link",
      "share.link_copied": "Link copied!",
      "share.locked_preview_desc": "Thumbnail, title, and duration stay hidden while locked.",
      "share.locked_preview_title": "PIN-locked LiveSeal video",
      "share.msg_copied": "3-line message copied!",
      "share.msg_folder_locked_line1": "LiveSeal Locked Case Folder",
      "share.msg_link_line": "Link: {url}",
      "share.msg_locked_line1": "LiveSeal Locked Proof",
      "share.msg_match_line": "Match Code: {code}",
      "share.msg_status_line": "Status: {status} • Match: {code}",
      "share.preview_heading": "Link Preview (how recipients see it)",
      "share.title": "Share & PIN Lock",
      "status.explain.changed": "Integrity checks failed for this video. Do not trust it — ask for a new live proof.",
      "status.explain.decided": "The requester has locked a final decision. It cannot be changed; create a new Request Link for a fresh check.",
      "status.explain.incomplete": "Clip was under 3 seconds or interrupted before completion. Do not rely on it — record again.",
      "status.explain.live": "Captured continuously with no detected edits. Review the clip and details below.",
      "status.explain.offline": "Internet was unavailable during capture, so live time could not be verified. Reconnect and record again.",
      "status.headline.changed": "Warning — changes detected in this video",
      "status.headline.decided": "Decision permanently locked",
      "status.headline.incomplete": "Incomplete video — not sealed",
      "status.headline.live": "Recorded live without edits",
      "status.headline.offline": "Recorded offline — live time unverified",
      "status.snapshot_stamp.changed": "WARNING: Tampered video detected — do not trust this crop",
      "status.snapshot_stamp.decided": "Cropped excerpt (Decision locked) — open full link to verify",
      "status.snapshot_stamp.incomplete": "WARNING: Incomplete unsealed video — do not trust this crop",
      "status.snapshot_stamp.live": "Cropped excerpt (from Live proof) — open full link to verify",
      "status.snapshot_stamp.offline": "WARNING: Recorded offline — live time unverified",
      "status.tag.changed": "Changed",
      "status.tag.decided": "Decided",
      "status.tag.incomplete": "Incomplete",
      "status.tag.live": "Live",
      "status.tag.offline": "Offline",
      "step.all_sides": "Show all sides",
      "step.final_handover": "Final handover",
      "step.label_id": "Label / ID number",
      "step.seal_condition": "Seal & condition",
      "step.working_test": "Working test",
      "sync.failed": "Upload paused — tap Retry",
      "sync.pending": "Sync pending",
      "sync.synced": "Synced with server",
      "sync.uploading": "Uploading ({percent}%)...",
      "theme.dark": "Dark",
      "theme.light": "Light",
      "time.period.afternoon": "pm",
      "time.period.evening": "pm",
      "time.period.morning": "am",
      "time.period.night_am": "am",
      "time.period.night_pm": "pm",
      "time_source.device_clock": "Device/Browser clock (verified server UTC requires backend)",
      "time_source.server_utc": "Verified server UTC clock",
      "timeline.angle": "Angle change",
      "timeline.audio_change": "Audio toggled",
      "timeline.code": "Code {code}",
      "timeline.code_plain": "Code",
      "timeline.end": "End",
      "timeline.interrupted": "Interrupted",
      "timeline.light_change": "Light check toggled",
      "timeline.sealed": "Sealed",
      "timeline.start": "Start",
      "timeline.step": "Step: {label}",
      "timeline.step_plain": "Step",
      "unit.bytes": "{n} B",
      "unit.kb": "{n} KB",
      "unit.mb": "{n} MB",
      "unit.min_sec_word": "{m}m {s}s",
      "unit.min_short": "m",
      "unit.sec_short": "s",
      "unit.sec_word": "{n}s",
      "voice.dlg.buyer_hold_guide": "Only your private buyer key shows these controls. Press and hold Looks Good for 2 seconds to lock your decision permanently.",
      "voice.dlg.camera_cancel_confirm": "Leaving now deletes this unfinished clip immediately and saves no proof. Tap Discard only if you are sure.",
      "voice.dlg.camera_interrupted_return": "Your previous recording was interrupted, so it was not sealed. Record a fresh video to create valid proof.",
      "voice.dlg.camera_ready_mic_off": "Cover private details first. Audio is currently turned Off — turn it On if you want sound recorded, then tap the record button.",
      "voice.dlg.camera_ready_mic_ok": "Before starting, cover any private address, number, or ID with paper. Camera is locked at 1x and your mic is hearing sound. Tap the round button and record for at least 3 seconds.",
      "voice.dlg.camera_ready_mic_quiet": "Cover private details before recording. Your mic is not picking up sound yet — check if it is blocked, or use silent hand-gesture mode.",
      "voice.dlg.camera_recording_earphone_step": "Next step: {step}",
      "voice.dlg.camera_recording_silent_mode": "Recording started — Voice Guide stays silent now to keep your real audio clean.",
      "voice.dlg.cat_docs": "Hold the camera directly above the documents so there are no shadows and every edge is clear. Cover private numbers first.",
      "voice.dlg.cat_item": "Show all sides and key details of the item slowly in good light. Tap Start Live Proof below when ready.",
      "voice.dlg.cat_other": "Hold steady in clear light and show the full subject along with any important close-up details.",
      "voice.dlg.cat_own_screen": "If you need to record this phone's own screen, you will need a second phone or a mirror.",
      "voice.dlg.cat_parcel": "Hold the camera straight above and show the intact seal and all four corners first. Turn the box with your hands rather than tilting the phone.",
      "voice.dlg.cat_room": "Start from one corner of the room and pan slowly across all four walls and the floor.",
      "voice.dlg.cat_vehicle": "Walk slowly around the vehicle in daylight to capture the full exterior and close-up details.",
      "voice.dlg.cat_work": "Show the finished work or handover clearly in good light so the other person can verify it immediately.",
      "voice.dlg.folder_detail_guide": "This folder contains {counts}. Tap any proof to inspect it in full.",
      "voice.dlg.folder_list_guide": "Group related proofs into a Case Folder here. Every proof inside keeps its own independent verification status.",
      "voice.dlg.guide_sheet_open": "This guide is for learning only — not real proof. Review all five statuses and browser versus server limits here.",
      "voice.dlg.home_welcome": "Create an unedited live video proof here. Start by choosing your category below — item, parcel, room, vehicle, documents, or work.",
      "voice.dlg.no_edit_locked_proof": "Sealed videos cannot be edited. Record a fresh video if you need to fix something.",
      "voice.dlg.pin_gate_guide": "This item is locked. Enter the 6-digit PIN to open it.",
      "voice.dlg.pin_locked_out": "Locked after 5 wrong attempts. Please wait until the lockout timer finishes.",
      "voice.dlg.request_create_guide": "Create two separate links here. Send the first link to the recorder, and keep the second private key link strictly to yourself. Never request OTPs, Aadhaar, or bank screens.",
      "voice.dlg.request_links_ready": "Both separate links are ready. Share the first link with the sender and keep the private key link strictly for yourself.",
      "voice.dlg.request_sensitive_warning": "Stop! Sensitive keywords were detected in this request. Never ask for or show OTPs, passwords, bank accounts, Aadhaar, or PAN on video.",
      "voice.dlg.result_audit_audio_mid_off": "Note: Audio was turned Off mid-recording. Pay close attention while reviewing this video.",
      "voice.dlg.result_audit_audio_silent": "Note: Microphone was on, but the recording was almost completely silent.",
      "voice.dlg.result_audit_light_mid_off": "Note: Light Check was turned Off mid-recording.",
      "voice.dlg.result_changed": "Warning — changes or tampering were detected in this video. Do not trust it and request a fresh live proof.",
      "voice.dlg.result_decided": "A final decision is already locked on this proof and cannot be changed. Create a new Request Link for another check.",
      "voice.dlg.result_device_clock_note": "Currently this timestamp uses your device clock.",
      "voice.dlg.result_incomplete": "This recording is incomplete because it was under 3 seconds or stopped early. Do not rely on it — record again for at least 3 seconds.",
      "voice.dlg.result_live": "This video was recorded live with no detected changes. You can play it back, or use Share, Zoom Check, and Report below.",
      "voice.dlg.result_offline": "This video was recorded offline, so live time could not be verified. Connect to the internet and record a new proof.",
      "voice.dlg.settings_open": "Adjust language, theme, Voice Guide speed or permanent mute, video quality, and local storage here.",
      "voice.dlg.share_pin_guide": "If this video is private, save a 6-digit PIN first — 5 wrong tries trigger a 15-minute lockout, and thumbnails stay hidden. Tap Copy 3-Line Message to share cleanly.",
      "voice.dlg.storage_warning": "Local browser storage is nearly full. Delete some older proofs before recording new ones.",
      "voice.dlg.tool_check_copy_guide": "Choose a video file from your phone here to verify whether its fingerprint matches a saved receipt.",
      "voice.dlg.tool_compare_guide": "Slide the center handle to compare before and after. Keep in mind that lighting or angle changes can look like differences.",
      "voice.dlg.tool_zoom_guide": "Zoom in and drag to inspect details. Saving a cropped snapshot automatically stamps the full-frame mini-map and status warning.",
      "voice.mute_hint_2x": "Want Voice Guide always off? Open Settings.",
      "voice.pill_perm_off": "Guide Off",
      "voice.pill_ready": "Voice Guide",
      "voice.pill_rec_quiet": "Quiet in REC",
      "voice.pill_speaking": "Guide speaking",
      "voice.pill_step_muted": "Muted here",
      "voice.pill_tap_unlock": "Tap for voice",
      "voice.replay_btn": "Replay",
      "voice.tts_unsupported": "Voice playback is unavailable on this device — follow the live caption bar.",
      "zoom.drag_hint": "Drag to pan around",
      "zoom.full_view_label": "Full View",
      "zoom.save_snapshot": "Save Cropped Snapshot (PNG)",
      "zoom.saved_toast": "Cropped snapshot saved.",
      "zoom.title": "Zoom Check"
    }
  };

  /* =========================================================================
   * 3. INTERNAL RUNTIME STATE & STORE BRIDGE
   * ========================================================================= */

  var _currentLang = DEFAULT_LANG;
  var _initialized = false;
  var _storeUnsub = null;
  var _changeListeners = [];

  function hasOwn(obj, key) {
    return Object.prototype.hasOwnProperty.call(obj, key);
  }

  function isValidLang(lang) {
    return SUPPORTED_LANGS.indexOf(lang) !== -1;
  }

  function resolveLang(langOverride) {
    if (isValidLang(langOverride)) return langOverride;
    return _currentLang;
  }

  function getStore() {
    return root && root.LiveSealStore ? root.LiveSealStore : null;
  }

  function syncDocumentLang(lang) {
    try {
      if (root && root.document && root.document.documentElement) {
        var meta = LOCALE_META[lang] || LOCALE_META[DEFAULT_LANG];
        root.document.documentElement.setAttribute('lang', meta.htmlLang);
        root.document.documentElement.setAttribute('dir', meta.dir);
      }
    } catch (_err) {
      /* Ignore in non-DOM test environments */
    }
  }

  function emitLangChange(newLang, prevLang) {
    var snapshot = _changeListeners.slice();
    for (var i = 0; i < snapshot.length; i++) {
      try {
        snapshot[i]({ lang: newLang, previous: prevLang });
      } catch (_err) {
        /* Isolate subscriber errors */
      }
    }
  }

  function wireStoreSubscription(store) {
    if (!store || typeof store.subscribe !== 'function' || _storeUnsub) return;
    _storeUnsub = store.subscribe('lang:change', function (payload) {
      if (!payload || !isValidLang(payload.lang)) return;
      if (payload.lang === _currentLang) return;
      var prev = _currentLang;
      _currentLang = payload.lang;
      syncDocumentLang(_currentLang);
      emitLangChange(_currentLang, prev);
    });
  }

  function init(opts) {
    var options = (opts && typeof opts === 'object') ? opts : {};
    var store = getStore();

    if (!_initialized) {
      _initialized = true;
      if (store && store.settings && typeof store.settings.getSettings === 'function') {
        try {
          var s = store.settings.getSettings();
          if (s && isValidLang(s.lang)) {
            _currentLang = s.lang;
          }
        } catch (_err) {
          /* Keep default */
        }
      }
      if (isValidLang(options.lang)) {
        _currentLang = options.lang;
      }
      wireStoreSubscription(store);
    } else {
      wireStoreSubscription(store);
      if (isValidLang(options.lang) && options.lang !== _currentLang) {
        setLang(options.lang);
      }
    }

    syncDocumentLang(_currentLang);
    return {
      ok: true,
      lang: _currentLang,
      meta: getLocaleMeta(_currentLang)
    };
  }

  function getLang() {
    if (!_initialized) init();
    return _currentLang;
  }

  function setLang(lang) {
    if (!_initialized) init();
    if (!isValidLang(lang)) {
      return { ok: false, error: 'invalid_language', lang: _currentLang };
    }
    var prev = _currentLang;
    if (lang === prev) {
      syncDocumentLang(_currentLang);
      return { ok: true, lang: _currentLang, changed: false };
    }

    var store = getStore();
    if (store && store.settings && typeof store.settings.setLanguage === 'function') {
      wireStoreSubscription(store);
      var res = store.settings.setLanguage(lang);
      if (res && res.ok === false) {
        return { ok: false, error: res.error || 'invalid_language', lang: _currentLang };
      }
      /* If store listener already updated _currentLang, avoid double emit */
      if (_currentLang !== lang) {
        _currentLang = lang;
        syncDocumentLang(_currentLang);
        emitLangChange(_currentLang, prev);
      }
      return { ok: true, lang: _currentLang, changed: true };
    }

    _currentLang = lang;
    syncDocumentLang(_currentLang);
    emitLangChange(_currentLang, prev);
    return { ok: true, lang: _currentLang, changed: true };
  }

  function getSupportedLanguages() {
    return SUPPORTED_LANGS.slice();
  }

  function getLocaleMeta(lang) {
    var code = resolveLang(lang);
    var m = LOCALE_META[code] || LOCALE_META[DEFAULT_LANG];
    return {
      code: m.code,
      htmlLang: m.htmlLang,
      speechLang: m.speechLang,
      fallbackSpeechLang: m.fallbackSpeechLang,
      nativeName: m.nativeName,
      dir: m.dir
    };
  }

  function onChange(fn) {
    if (typeof fn !== 'function') return function () {};
    _changeListeners.push(fn);
    return function unsubscribeI18n() {
      var idx = _changeListeners.indexOf(fn);
      if (idx !== -1) _changeListeners.splice(idx, 1);
    };
  }

  /* =========================================================================
   * 4. CORE TRANSLATION & SAFE INTERPOLATION
   * ========================================================================= */

  function hasKey(key, lang) {
    if (typeof key !== 'string' || !key) return false;
    var code = resolveLang(lang);
    return Boolean(DICTIONARY[code] && hasOwn(DICTIONARY[code], key));
  }

  function interpolate(template, vars) {
    if (!vars || typeof vars !== 'object') return template;
    /* Single-pass replacement prevents recursive double-interpolation */
    return template.replace(/\{([a-zA-Z0-9_]+)\}/g, function (_match, name) {
      if (!hasOwn(vars, name) || vars[name] === null || vars[name] === undefined) {
        return '';
      }
      return String(vars[name]);
    });
  }

  function t(key, vars, langOverride) {
    if (!_initialized) init();
    if (typeof key !== 'string' || !key) return '';
    var code = resolveLang(langOverride);
    var raw = null;
    if (DICTIONARY[code] && hasOwn(DICTIONARY[code], key)) {
      raw = DICTIONARY[code][key];
    } else if (DICTIONARY.en && hasOwn(DICTIONARY.en, key)) {
      raw = DICTIONARY.en[key];
    } else {
      return key;
    }
    return interpolate(raw, vars);
  }

  /* =========================================================================
   * 5. NON-DESTRUCTIVE IN-PLACE DOM LOCALIZATION
   *    Updates labels/placeholders/aria without touching <video> or <input> values!
   * ========================================================================= */

  function parseVarsAttr(raw) {
    if (!raw || typeof raw !== 'string') return null;
    try {
      var parsed = JSON.parse(raw);
      return (parsed && typeof parsed === 'object') ? parsed : null;
    } catch (_err) {
      return null;
    }
  }

  function applySingleElement(el, lang) {
    if (!el || typeof el.getAttribute !== 'function') return;
    var vars = parseVarsAttr(el.getAttribute('data-i18n-vars'));

    var textKey = el.getAttribute('data-i18n');
    if (textKey) {
      el.textContent = t(textKey, vars, lang);
    }

    var phKey = el.getAttribute('data-i18n-placeholder');
    if (phKey && 'placeholder' in el) {
      el.placeholder = t(phKey, vars, lang);
    }

    var ariaKey = el.getAttribute('data-i18n-aria');
    if (ariaKey) {
      el.setAttribute('aria-label', t(ariaKey, vars, lang));
    }

    var titleKey = el.getAttribute('data-i18n-title');
    if (titleKey) {
      el.setAttribute('title', t(titleKey, vars, lang));
    }
  }

  function applyDOM(rootEl, langOverride) {
    if (!_initialized) init();
    var code = resolveLang(langOverride);
    var target = rootEl || (root && root.document ? root.document : null);
    if (!target || typeof target.querySelectorAll !== 'function') {
      return { ok: false, updated: 0 };
    }

    syncDocumentLang(code);
    var selector = '[data-i18n],[data-i18n-placeholder],[data-i18n-aria],[data-i18n-title]';
    var nodes = target.querySelectorAll(selector);
    var count = 0;

    if (rootEl && typeof rootEl.matches === 'function' && rootEl.matches(selector)) {
      applySingleElement(rootEl, code);
      count += 1;
    }
    for (var i = 0; i < nodes.length; i++) {
      applySingleElement(nodes[i], code);
      count += 1;
    }
    return { ok: true, updated: count, lang: code };
  }

  /* =========================================================================
   * 6. PURE LOCALIZED DATE, TIME, DURATION & UNIT FORMATTERS
   * ========================================================================= */

  function pad2(n) {
    var num = Math.max(0, Math.floor(Number(n) || 0));
    return (num < 10 ? '0' : '') + String(num);
  }

  function getTimestampParts(ts) {
    var store = getStore();
    if (store && store.utils && typeof store.utils.formatLocalTimestampParts === 'function') {
      return store.utils.formatLocalTimestampParts(ts);
    }
    var d = new Date(typeof ts === 'number' && isFinite(ts) ? ts : Date.now());
    if (isNaN(d.getTime())) d = new Date();
    var h24 = d.getHours();
    var h12 = h24 % 12;
    if (h12 === 0) h12 = 12;
    return {
      timestampMs: d.getTime(),
      year: d.getFullYear(),
      monthIndex: d.getMonth(),
      day: d.getDate(),
      hour24: h24,
      hour12: h12,
      minute: d.getMinutes(),
      second: d.getSeconds(),
      period: h24 < 12 ? 'am' : 'pm'
    };
  }

  function getDayPeriodKey(hour24) {
    if (hour24 >= 4 && hour24 <= 11) return 'time.period.morning';
    if (hour24 >= 12 && hour24 <= 15) return 'time.period.afternoon';
    if (hour24 >= 16 && hour24 <= 19) return 'time.period.evening';
    if (hour24 >= 20) return 'time.period.night_pm';
    return 'time.period.night_am';
  }

  function formatDateOnly(ts, langOverride) {
    var code = resolveLang(langOverride);
    var p = getTimestampParts(ts);
    var months = MONTHS_SHORT[code] || MONTHS_SHORT.en;
    var monthLabel = months[p.monthIndex] || months[0];
    return p.day + ' ' + monthLabel + ' ' + p.year;
  }

  function formatTimeOnly(ts, langOverride) {
    var code = resolveLang(langOverride);
    var p = getTimestampParts(ts);
    var periodLabel = t(getDayPeriodKey(p.hour24), null, code);
    var clock = p.hour12 + ':' + pad2(p.minute);
    /* Hindi & Hinglish use natural Indian order: 'सुबह 9:30' / 'shaam 6:10' (zero English am/pm!) */
    if (code === 'hi' || code === 'hing') {
      return periodLabel + ' ' + clock;
    }
    return clock + ' ' + periodLabel;
  }

  function formatDateTime(ts, langOverride) {
    var code = resolveLang(langOverride);
    return formatDateOnly(ts, code) + ', ' + formatTimeOnly(ts, code);
  }

  function formatDuration(sec) {
    var total = Math.max(0, Math.floor(typeof sec === 'number' && isFinite(sec) ? sec : 0));
    var mins = Math.floor(total / 60);
    var rem = total % 60;
    return mins + ':' + pad2(rem);
  }

  function formatDurationWords(sec, langOverride) {
    var code = resolveLang(langOverride);
    var total = Math.max(0, Math.floor(typeof sec === 'number' && isFinite(sec) ? sec : 0));
    if (total < 60) {
      return t('unit.sec_word', { n: total }, code);
    }
    var mins = Math.floor(total / 60);
    var rem = total % 60;
    return t('unit.min_sec_word', { m: mins, s: rem }, code);
  }

  function formatLockoutTime(ms, langOverride) {
    var code = resolveLang(langOverride);
    var totalSec = Math.max(0, Math.ceil((typeof ms === 'number' && isFinite(ms) ? ms : 0) / 1000));
    var mins = Math.floor(totalSec / 60);
    var rem = totalSec % 60;
    if (mins <= 0) {
      return t('unit.sec_word', { n: rem }, code);
    }
    return t('unit.min_sec_word', { m: mins, s: rem }, code);
  }

  function formatBytes(bytes, langOverride) {
    var code = resolveLang(langOverride);
    var b = Math.max(0, Number(bytes) || 0);
    if (b < 1024) {
      return t('unit.bytes', { n: Math.round(b) }, code);
    }
    if (b < 1024 * 1024) {
      var kb = Math.round((b / 1024) * 10) / 10;
      return t('unit.kb', { n: kb }, code);
    }
    var mb = Math.round((b / (1024 * 1024)) * 100) / 100;
    return t('unit.mb', { n: mb }, code);
  }

  /* =========================================================================
   * 7. SEMANTIC HELPERS (ALIGNED 1-TO-1 WITH js/store.js CONTRACTS)
   * ========================================================================= */

  function getCategoryLabel(categoryId, langOverride) {
    var code = resolveLang(langOverride);
    var key = 'cat.' + categoryId;
    return hasKey(key, code) ? t(key, null, code) : t('cat.item', null, code);
  }

  function getCategoryFullLabel(categoryId, langOverride) {
    var code = resolveLang(langOverride);
    var key = 'cat.full.' + categoryId;
    return hasKey(key, code) ? t(key, null, code) : t('cat.full.item', null, code);
  }

  /* Strictly enforces that phone-screen mirror tip ONLY shows when isOwnScreen === true */
  function getCategoryGuidance(categoryId, isOwnScreen, langOverride) {
    var code = resolveLang(langOverride);
    var safeId = hasKey('cat.' + categoryId, code) ? categoryId : 'item';
    var tipKey = isOwnScreen ? 'cat.tip.own_screen' : ('cat.tip.' + safeId);
    var voiceShortKey = isOwnScreen ? 'cat_own_screen' : ('cat_' + safeId);
    var dlg = getVoiceDialogue(voiceShortKey, null, code);
    return {
      categoryId: safeId,
      isOwnScreen: Boolean(isOwnScreen),
      shortTip: t(tipKey, null, code),
      voiceKey: voiceShortKey,
      voiceText: dlg.text
    };
  }

  function getChecklistStepLabel(stepId, langOverride) {
    var code = resolveLang(langOverride);
    var key = 'step.' + stepId;
    return hasKey(key, code) ? t(key, null, code) : String(stepId || '');
  }

  function getStatusInfo(status, langOverride) {
    var code = resolveLang(langOverride);
    var safeStatus = hasOwn(STATUS_COLORS, status) ? status : 'incomplete';
    var voiceKey = 'result_' + safeStatus;
    var dlg = getVoiceDialogue(voiceKey, null, code);
    return {
      id: safeStatus,
      color: STATUS_COLORS[safeStatus],
      tag: t('status.tag.' + safeStatus, null, code),
      headline: t('status.headline.' + safeStatus, null, code),
      explain: t('status.explain.' + safeStatus, null, code),
      snapshotStamp: t('status.snapshot_stamp.' + safeStatus, null, code),
      voiceKey: voiceKey,
      voiceText: dlg.text
    };
  }

  function getDecisionLabel(outcome, langOverride) {
    var code = resolveLang(langOverride);
    if (outcome === 'approved') return t('decision.approved', null, code);
    if (outcome === 'reRecord') return t('decision.reRecord', null, code);
    return t('decision.pending', null, code);
  }

  function getCameraFacingLabel(facing, langOverride) {
    var code = resolveLang(langOverride);
    var key = 'facing.' + facing;
    return hasKey(key, code) ? t(key, null, code) : t('facing.environment', null, code);
  }

  function getTimeSourceLabel(timeSource, langOverride) {
    var code = resolveLang(langOverride);
    var key = 'time_source.' + timeSource;
    return hasKey(key, code) ? t(key, null, code) : t('time_source.device_clock', null, code);
  }

  function getMediaStateLabel(mediaState, langOverride) {
    var code = resolveLang(langOverride);
    var key = 'media_state.' + mediaState;
    return hasKey(key, code) ? t(key, null, code) : t('media_state.missing', null, code);
  }

  function getAudioAuditInfo(auditOrCode, langOverride) {
    var code = resolveLang(langOverride);
    var auditCode = (auditOrCode && typeof auditOrCode === 'object') ? auditOrCode.code : auditOrCode;
    var key = 'audio_audit.' + auditCode;
    var text = hasKey(key, code) ? t(key, null, code) : t('audio_audit.off', null, code);
    var isWarning = auditCode === 'turned_off_mid' || auditCode === 'silent';
    var gestureNote = (auditOrCode && typeof auditOrCode === 'object' && auditOrCode.silentGestureUsed)
      ? t('audio_audit.gesture_note', null, code)
      : null;
    return {
      code: auditCode || 'off',
      text: text,
      isWarning: isWarning,
      gestureNote: gestureNote
    };
  }

  function getLightAuditInfo(auditOrCode, langOverride) {
    var code = resolveLang(langOverride);
    var auditCode = (auditOrCode && typeof auditOrCode === 'object') ? auditOrCode.code : auditOrCode;
    var key = 'light_audit.' + auditCode;
    var text = hasKey(key, code) ? t(key, null, code) : t('light_audit.off', null, code);
    return {
      code: auditCode || 'off',
      text: text,
      isWarning: auditCode === 'turned_off_mid'
    };
  }

  function getCityEstimateText(cityObj, langOverride) {
    var code = resolveLang(langOverride);
    if (!cityObj || !cityObj.enabled || cityObj.status === 'off') {
      return t('city.off', null, code);
    }
    if (cityObj.status === 'resolved' && cityObj.label) {
      return String(cityObj.label);
    }
    return t('city.requires_backend', null, code);
  }

  function getRequestStatusLabel(reqStatus, langOverride) {
    var code = resolveLang(langOverride);
    var key = 'req.status.' + reqStatus;
    return hasKey(key, code) ? t(key, null, code) : t('req.status.open', null, code);
  }

  function getChunkStatusLabel(chunkStatus, langOverride) {
    var code = resolveLang(langOverride);
    var key = 'chunk.' + chunkStatus;
    return hasKey(key, code) ? t(key, null, code) : t('chunk.ok', null, code);
  }

  function getTimelineLabel(eventObj, langOverride) {
    var code = resolveLang(langOverride);
    if (!eventObj || typeof eventObj !== 'object') return '';
    var type = eventObj.type;
    if (type === 'code') {
      if (eventObj.label) return t('timeline.code', { code: eventObj.label }, code);
      return t('timeline.code_plain', null, code);
    }
    if (type === 'step') {
      var stepTxt = eventObj.stepId
        ? getChecklistStepLabel(eventObj.stepId, code)
        : (eventObj.label || '');
      return stepTxt ? t('timeline.step', { label: stepTxt }, code) : t('timeline.step_plain', null, code);
    }
    var key = 'timeline.' + type;
    return hasKey(key, code) ? t(key, null, code) : String(type || '');
  }

  function getRetentionSummary(retInfo, langOverride) {
    var code = resolveLang(langOverride);
    if (!retInfo || typeof retInfo !== 'object') return '';
    if (retInfo.expired) {
      return t('retention.expired_label', null, code);
    }
    var parts = [t('retention.days_label', { days: retInfo.days || 7 }, code)];
    if (retInfo.maxViews !== null && retInfo.maxViews !== undefined) {
      parts.push(t('retention.views_count', { count: retInfo.maxViews }, code));
    } else {
      parts.push(t('retention.views_unlimited', null, code));
    }
    var summary = parts.join(' • ');
    if (retInfo.hasDualRule) {
      summary += ' — ' + t('retention.dual_rule', null, code);
    }
    if (retInfo.lockedByRequest) {
      summary += ' ' + t('retention.locked_by_request', null, code);
    }
    return summary;
  }

  function getFolderCountsText(summary, langOverride) {
    var code = resolveLang(langOverride);
    if (!summary || typeof summary !== 'object' || !summary.total) {
      return t('folder.items_count', { count: 0 }, code);
    }
    var order = ['live', 'decided', 'incomplete', 'offline', 'changed', 'expired'];
    var parts = [];
    for (var i = 0; i < order.length; i++) {
      var k = order[i];
      var n = Number(summary[k]) || 0;
      if (n > 0) {
        parts.push(t('folder.count.' + k, { n: n }, code));
      }
    }
    return parts.length > 0 ? parts.join(' • ') : t('folder.items_count', { count: summary.total }, code);
  }

  function getStorageStatusText(health, langOverride) {
    var code = resolveLang(langOverride);
    if (!health || typeof health !== 'object') return '';
    var st = health.status || 'ok';
    var pct = typeof health.percentUsed === 'number' ? health.percentUsed : 0;
    var key = 'settings.storage_' + st;
    return hasKey(key, code) ? t(key, { percent: pct }, code) : t('settings.storage_ok', { percent: pct }, code);
  }

  function getErrorText(errorCode, vars, langOverride) {
    var code = resolveLang(langOverride);
    if (typeof errorCode === 'string' && errorCode) {
      var key = errorCode.indexOf('err.') === 0 ? errorCode : ('err.' + errorCode);
      if (hasKey(key, code)) {
        return t(key, vars, code);
      }
    }
    return t('err.unknown_error', vars, code);
  }

  /* =========================================================================
   * 8. VOICE GUIDE DIALOGUE RESOLVER (FOR CHUNK 4: js/voice.js)
   * ========================================================================= */

  function getVoiceDialogue(voiceKey, vars, langOverride) {
    var code = resolveLang(langOverride);
    var rawKey = typeof voiceKey === 'string' ? voiceKey.trim() : '';
    var shortKey = rawKey.indexOf(VOICE_DLG_PREFIX) === 0
      ? rawKey.slice(VOICE_DLG_PREFIX.length)
      : rawKey;
    var dictKey = VOICE_DLG_PREFIX + shortKey;
    var found = hasKey(dictKey, code);
    var meta = LOCALE_META[code] || LOCALE_META[DEFAULT_LANG];
    return {
      key: shortKey,
      dictKey: dictKey,
      found: found,
      text: found ? t(dictKey, vars, code) : '',
      lang: code,
      speechLang: meta.speechLang,
      fallbackSpeechLang: meta.fallbackSpeechLang,
      clipPath: shortKey ? ('audio/' + code + '/' + shortKey + '.mp3') : null
    };
  }

  function getAllVoiceKeys() {
    var keys = Object.keys(DICTIONARY.en);
    var out = [];
    for (var i = 0; i < keys.length; i++) {
      if (keys[i].indexOf(VOICE_DLG_PREFIX) === 0) {
        out.push(keys[i].slice(VOICE_DLG_PREFIX.length));
      }
    }
    return out;
  }

  /* =========================================================================
   * 9. PRIVACY-SAFE 3-LINE SHARE MESSAGE BUILDER (WHATSAPP / DM / EMAIL)
   *    Rule: When locked === true, leaks ZERO title, category, duration, or time!
   * ========================================================================= */

  function build3LineShareMessage(type, safeView, linkUrl, langOverride) {
    var code = resolveLang(langOverride);
    if (!safeView || typeof safeView !== 'object') return '';
    var matchCode = safeView.matchCode || '';
    var cleanUrl = typeof linkUrl === 'string' ? linkUrl.trim() : '';
    var lines = [];

    if (type === 'folder') {
      if (safeView.locked) {
        lines.push(t('share.msg_folder_locked_line1', null, code));
        lines.push(t('share.msg_match_line', { code: matchCode }, code));
      } else {
        var countsTxt = getFolderCountsText(safeView.summary, code);
        var folderTitle = safeView.name || t('folder.title', null, code);
        lines.push(folderTitle + ' • ' + countsTxt);
        lines.push(t('share.msg_match_line', { code: matchCode }, code));
      }
    } else {
      if (safeView.locked) {
        lines.push(t('share.msg_locked_line1', null, code));
        lines.push(t('share.msg_match_line', { code: matchCode }, code));
      } else {
        var title = safeView.customTitle || getCategoryLabel(safeView.categoryId, code);
        var durStr = formatDuration(safeView.durationSec);
        var timeStr = formatDateTime(safeView.createdAt, code);
        var stInfo = getStatusInfo(safeView.status, code);
        lines.push(title + ' • ' + durStr + ' • ' + timeStr);
        lines.push(t('share.msg_status_line', { status: stInfo.tag, code: matchCode }, code));
      }
    }

    if (cleanUrl) {
      lines.push(t('share.msg_link_line', { url: cleanUrl }, code));
    }
    return lines.join('\n');
  }

  /* =========================================================================
   * 10. BUILT-IN RUNTIME DICTIONARY SELF-AUDIT
   * ========================================================================= */

  function extractPlaceholders(str) {
    var matches = [];
    if (typeof str !== 'string') return matches;
    str.replace(/\{([a-zA-Z0-9_]+)\}/g, function (_m, name) {
      if (matches.indexOf(name) === -1) matches.push(name);
      return '';
    });
    matches.sort();
    return matches;
  }

  function auditDictionary() {
    var allKeysSet = {};
    var i, j, lang, k;
    for (i = 0; i < SUPPORTED_LANGS.length; i++) {
      lang = SUPPORTED_LANGS[i];
      var ks = Object.keys(DICTIONARY[lang]);
      for (j = 0; j < ks.length; j++) {
        allKeysSet[ks[j]] = true;
      }
    }
    var allKeys = Object.keys(allKeysSet).sort();
    var missingKeys = [];
    var placeholderMismatches = [];
    var scriptLeaks = [];
    var devanagari = /[\u0900-\u097F]/;

    for (i = 0; i < allKeys.length; i++) {
      k = allKeys[i];
      var baseVars = null;
      for (j = 0; j < SUPPORTED_LANGS.length; j++) {
        lang = SUPPORTED_LANGS[j];
        if (!hasOwn(DICTIONARY[lang], k) || !DICTIONARY[lang][k]) {
          missingKeys.push(lang + ':' + k);
          continue;
        }
        var val = DICTIONARY[lang][k];
        var vars = extractPlaceholders(val).join(',');
        if (baseVars === null) {
          baseVars = vars;
        } else if (vars !== baseVars) {
          placeholderMismatches.push(k);
        }
        if ((lang === 'hing' || lang === 'en') && devanagari.test(val)) {
          scriptLeaks.push(lang + ':' + k);
        }
      }
    }

    /* Cross-check store.js CONSTANTS if loaded */
    var missingEnumKeys = [];
    var store = getStore();
    if (store && store.CONSTANTS) {
      var C = store.CONSTANTS;
      var checks = [
        ['cat.', C.CATEGORIES],
        ['step.', C.CHECKLIST_STEP_IDS],
        ['status.tag.', C.STATUSES],
        ['status.headline.', C.STATUSES],
        ['status.explain.', C.STATUSES],
        ['status.snapshot_stamp.', C.STATUSES],
        ['decision.', C.DECISION_OUTCOMES],
        ['facing.', C.CAMERA_FACINGS],
        ['time_source.', C.TIME_SOURCES],
        ['media_state.', C.MEDIA_STATES],
        ['audio_audit.', C.AUDIO_AUDIT_CODES],
        ['light_audit.', C.LIGHT_AUDIT_CODES],
        ['req.status.', C.REQUEST_STATUSES],
        ['timeline.', C.TIMELINE_TYPES]
      ];
      for (i = 0; i < checks.length; i++) {
        var prefix = checks[i][0];
        var arr = checks[i][1];
        if (!Array.isArray(arr)) continue;
        for (j = 0; j < arr.length; j++) {
          var fullKey = prefix + arr[j];
          if (!hasOwn(DICTIONARY.en, fullKey)) {
            missingEnumKeys.push(fullKey);
          }
        }
      }
    }

    var ok = missingKeys.length === 0 &&
      placeholderMismatches.length === 0 &&
      scriptLeaks.length === 0 &&
      missingEnumKeys.length === 0;

    return {
      ok: ok,
      keyCount: allKeys.length,
      totalStrings: allKeys.length * SUPPORTED_LANGS.length,
      voiceDialogueCount: getAllVoiceKeys().length,
      missingKeys: missingKeys,
      placeholderMismatches: placeholderMismatches,
      scriptLeaks: scriptLeaks,
      missingEnumKeys: missingEnumKeys
    };
  }

  /* =========================================================================
   * 11. PUBLIC API SURFACE (LOCKED CONTRACT FOR CHUNKS 3..14)
   * ========================================================================= */

  return {
    SUPPORTED_LANGS: SUPPORTED_LANGS,
    DEFAULT_LANG: DEFAULT_LANG,
    LOCALE_META: LOCALE_META,
    init: init,
    getLang: getLang,
    setLang: setLang,
    getSupportedLanguages: getSupportedLanguages,
    getLocaleMeta: getLocaleMeta,
    t: t,
    hasKey: hasKey,
    onChange: onChange,
    applyDOM: applyDOM,

    format: {
      dateTime: formatDateTime,
      dateOnly: formatDateOnly,
      timeOnly: formatTimeOnly,
      duration: formatDuration,
      durationWords: formatDurationWords,
      lockoutTime: formatLockoutTime,
      bytes: formatBytes
    },

    semantic: {
      getCategoryLabel: getCategoryLabel,
      getCategoryFullLabel: getCategoryFullLabel,
      getCategoryGuidance: getCategoryGuidance,
      getChecklistStepLabel: getChecklistStepLabel,
      getStatusInfo: getStatusInfo,
      getDecisionLabel: getDecisionLabel,
      getCameraFacingLabel: getCameraFacingLabel,
      getTimeSourceLabel: getTimeSourceLabel,
      getMediaStateLabel: getMediaStateLabel,
      getAudioAuditInfo: getAudioAuditInfo,
      getLightAuditInfo: getLightAuditInfo,
      getCityEstimateText: getCityEstimateText,
      getRequestStatusLabel: getRequestStatusLabel,
      getChunkStatusLabel: getChunkStatusLabel,
      getTimelineLabel: getTimelineLabel,
      getRetentionSummary: getRetentionSummary,
      getFolderCountsText: getFolderCountsText,
      getStorageStatusText: getStorageStatusText,
      getErrorText: getErrorText,
      build3LineShareMessage: build3LineShareMessage
    },

    voice: {
      getDialogue: getVoiceDialogue,
      getAllKeys: getAllVoiceKeys
    },

    auditDictionary: auditDictionary
  };
}));
