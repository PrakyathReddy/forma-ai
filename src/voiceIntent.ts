import { moves, type Lang } from "./domain.ts";

// A missed reply carries no information about the user's schedule.
export const retryQuestion: Record<Lang, string> = {
  "en-IN": "I didn’t catch that. Could you say it again?",
  "te-IN": "సరిగ్గా వినిపించలేదు. మళ్లీ చెబుతారా?",
  "hi-IN": "मुझे ठीक से सुनाई नहीं दिया। फिर से कहेंगे?",
  "ta-IN": "சரியாகக் கேட்கவில்லை. மீண்டும் சொல்ல முடியுமா?",
  "kn-IN": "ಸರಿಯಾಗಿ ಕೇಳಿಸಲಿಲ್ಲ. ಮತ್ತೊಮ್ಮೆ ಹೇಳುತ್ತೀರಾ?",
  "bn-IN": "ঠিক শুনতে পাইনি। আরেকবার বলবেন?",
  "mr-IN": "नीट ऐकू आलं नाही. पुन्हा सांगाल का?",
  "gu-IN": "બરાબર સંભળાયું નહીં. ફરી કહેશો?",
  "pa-IN": "ਠੀਕ ਤਰ੍ਹਾਂ ਸੁਣਿਆ ਨਹੀਂ। ਦੁਬਾਰਾ ਦੱਸੋਗੇ?",
  "ml-IN": "ശരിക്ക് കേട്ടില്ല. ഒന്നുകൂടി പറയാമോ?",
  "od-IN": "ଭଲ ଭାବେ ଶୁଣିପାରିଲି ନାହିଁ। ଆଉ ଥରେ କହିବେ କି?",
};

// Used on both sides of /api/adjust. A model may suggest changes, but only
// these exact, local replies can authorize the proposal that was just spoken.
export type VoiceCommand =
  | "stop"
  | "pause"
  | "accept"
  | "decline"
  | "resume"
  | "repeat"
  | "rest"
  | "mute"
  | "uncertain";

// Match whole phrases across scripts. JS \b only treats ASCII as word characters.
function phrases(list: string) {
  return new Set(list.split("|").map((s) => s.normalize("NFKC")));
}
const accept = phrases(
  "yes|yeah|yep|okay|ok|o k|all right|alright|go ahead|do it|let us do it|lets do it|i agree|i accept|confirm|" +
    "అవును|అవునండి|సరే|సరే అండి|సరేనండి|ఓకే అండి|ఓకే|ఓకె|అలాగే|avunu|avunandi|sare|sarey|sare andi|alage|" +
    "हाँ|हां|हाँ जी|हां जी|जी हाँ|जी हां|ठीक है|ओके|haan|han|haan ji|theek hai|thik hai|ha ji|" +
    "ஆம்|ஆமாம்|ஆமா|சரி|சரிங்க|ஓகே|ஆமாங்க|aam|aama|aamam|sari|seri|" +
    "ಹೌದು|ಸರಿ|ಓಕೆ|ಆಯ್ತು|ಹೌದೂ|haudu|houdu|aytu|" +
    "হ্যাঁ|হ্যাঁ ঠিক আছে|হ্যাঁজি|হ্যাঁ জি|হ্যা|হাঁ|ঠিক আছে|আচ্ছা|ওকে|hya|hyan|thik ache|thik achhe|" +
    "हो|होय|हो चालेल|हो नक्की|चालेल|ठीक आहे|ठिक आहे|ओके|ho|hoy|chalel|thik aahe|thik ahe|" +
    "હા|હાં|હા જી|બરાબર|ઠીક છે|ઓકે|haa|barabar|thik che|thik chhe|" +
    "അതെ|ആണ്|ശരി|ശെരി|ഓക്കെ|ഓക്കേ|athe|sheri|shari|" +
    "ਹਾਂ|ਹਾਂ ਜੀ|ਜੀ ਹਾਂ|ਹਾਂਜੀ|ਠੀਕ ਹੈ|ਓਕੇ|hanji|haanji|theek aa|" +
    "ହଁ|ହଁ ଆଜ୍ଞା|ହଁ ହଁ|ହଉ|ଠିକ୍ ଅଛି|ଠିକ ଅଛି|ଓକେ|han agyan|hau|thik achhi|thik achi",
);
const decline = phrases(
  "no|nope|no thanks|no thank you|not now|no break|no rest|విరామం వద్దు|ವಿಶ್ರಾಂತಿ ಬೇಡ|వద్దు|వొద్దు|కాదు|లేదు|vaddu|oddu|kaadu|kadu|ledu|" +
    "नहीं|नही|ना|नहीं चाहिए|nahi|nahin|இல்லை|இல்ல|வேண்டாம்|வேணாம்|illai|vendam|venam|ಇಲ್ಲ|ಬೇಡ|ಬೇಡಾ|beda|illa|" +
    "না|এখন না|চাই না|না ধন্যবাদ|na|ekhon na|" +
    "नाही|नको|आत्ता नको|naahi|nako|atta nako|" +
    "ના|નહીં|નહિ|હમણાં નહીં|ના આભાર|na aabhar|" +
    "ഇല്ല|വേണ്ട|ഇപ്പോൾ വേണ്ട|venda|ippo venda|" +
    "ਨਹੀਂ|ਨਹੀ|ਨਾ|ਹੁਣ ਨਹੀਂ|nai|hun nahi|" +
    "ନା|ନାହିଁ|ଦରକାର ନାହିଁ|ଏବେ ନୁହେଁ|nahin|ebe nuhen",
);
const resume = phrases(
  "continue|resume|keep going|im ready|i am ready|ready|lets continue|start|go|lets start|skip rest|skip the rest|skip break|skip the break|" +
    "కొనసాగించు|కొనసాగించండి|కొనసాగిద్దాం|కంటిన్యూ|కంటిన్యూ చేయి|కంటిన్యూ చేయండి|continue chey|konasaginchu|స్టార్ట్|స్టార్ట్ చేయి|మొదలుపెట్టు|మొదలుపెట్టండి|మొదలుపెడదాం|గో|రెస్ట్ స్కిప్ చేయి|విరామం దాటవేయి|" +
    "जारी रखो|जारी रखें|फिर शुरू करो|चालू करो|कंटिन्यू|jaari rakho|jari rakho|शुरू|शुरु|शुरू करो|शुरू करें|स्टार्ट|गो|आराम छोड़ो|ब्रेक छोड़ो|shuru|shuru karo|" +
    "தொடரவும்|தொடருங்கள்|தொடரு|தொடரலாம்|thodaru|தொடங்கு|தொடங்குங்கள்|தொடங்கலாம்|ஸ்டார்ட்|கோ|ஓய்வைத் தவிர்|தொடங்கவும்|thodangu|" +
    "ಮುಂದುವರಿಸಿ|ಮುಂದುವರೆಸಿ|ಮುಂದುವರಿಸು|munduvarisi|ಪ್ರಾರಂಭಿಸಿ|ಪ್ರಾರಂಭಿಸು|ಶುರು ಮಾಡಿ|ಆರಂಭಿಸಿ|ಸ್ಟಾರ್ಟ್|ಗೋ|ವಿಶ್ರಾಂತಿ ಬಿಟ್ಟುಬಿಡಿ|prarambhisi|" +
    "শুরু|শুরু করো|শুরু কর|শুরু করুন|চালিয়ে যাও|চালিয়ে যান|চালু করো|চালিয়ে যাওয়া যাক|স্টার্ট|shuru korun|shuru koro|chaliye jao|chaliye jan|" +
    "सुरू|सुरु|सुरू करा|सुरु करा|सुरू कर|पुढे चला|पुढे जा|चालू ठेवा|suru kara|shuru kara|pudhe chala|chalu theva|" +
    "શરૂ|શરૂ કરો|શરૂ કર|ચાલુ રાખો|આગળ વધો|સ્ટાર્ટ|sharu karo|chalu rakho|aagal vadho|" +
    "തുടങ്ങാം|തുടങ്ങൂ|തുടങ്ങുക|തുടരൂ|തുടരുക|തുടരാം|സ്റ്റാർട്ട്|thudangam|thudangaam|thudangu|thudaram|thudaru|" +
    "ਸ਼ੁਰੂ|ਸ਼ੁਰੂ ਕਰੋ|ਸ਼ੁਰੂ ਕਰ|ਸ਼ੁਰੂ ਕਰ ਦਿਓ|ਚਾਲੂ ਰੱਖੋ|ਜਾਰੀ ਰੱਖੋ|ਅੱਗੇ ਵਧੋ|ਸਟਾਰਟ|shuru kro|jaari rakho|agge vadho|" +
    "ଆରମ୍ଭ|ଆରମ୍ଭ କର|ଆରମ୍ଭ କରନ୍ତୁ|ଜାରି ରଖ|ଜାରି ରଖନ୍ତୁ|ଆଗକୁ ବଢ଼ନ୍ତୁ|ଷ୍ଟାର୍ଟ|arambha kara|arambha karantu|arambha karo|jari rakha|agaku badha",
);
const repeat = phrases(
  "again|repeat|restart|reset|start over|one more time|test again|repeat the test|restart the test|reset the test|" +
    "మళ్లీ|మళ్ళీ|మరోసారి|ఇంకోసారి|మళ్లీ చేద్దాం|మళ్లీ మొదలుపెట్టు|రిపీట్|రీస్టార్ట్|రీసెట్|malli|malli cheddam|" +
    "फिर से|एक बार और|दोहराओ|दोहराएँ|फिर से शुरू करो|रिपीट|रीस्टार्ट|रीसेट|phir se|fir se|" +
    "மீண்டும்|மறுபடியும்|மறுபடி|இன்னொரு முறை|மீண்டும் தொடங்கு|ரிபீட்|ரீஸ்டார்ட்|ரீசெட்|meendum|" +
    "ಮತ್ತೆ|ಮತ್ತೊಮ್ಮೆ|ಇನ್ನೊಮ್ಮೆ|ಮತ್ತೆ ಪ್ರಾರಂಭಿಸಿ|ರಿಪೀಟ್|ರೀಸ್ಟಾರ್ಟ್|ರೀಸೆಟ್|matte|mattomme|" +
    "আবার|আবার করুন|আরেকবার|আর একবার|আরও একবার|abar|aabar|arekbar|" +
    "पुन्हा|पुन्हा करा|परत|परत करा|आणखी एकदा|punha|punha kara|parat|parat kara|" +
    "ફરી|ફરીથી|ફરી કરો|ફરી એકવાર|ફરી એક વાર|fari|farithi|fari thi|fari karo|" +
    "വീണ്ടും|വീണ്ടും ചെയ്യാം|ഒന്നുകൂടി|ഒന്നു കൂടി|ഒരിക്കൽ കൂടി|veendum|veendhum|onnu koodi|" +
    "ਫਿਰ|ਫੇਰ|ਦੁਬਾਰਾ|ਫਿਰ ਤੋਂ|ਇੱਕ ਵਾਰ ਹੋਰ|ਮੁੜ|phir|fir|pher|fer|dubara|dobara|phir ton|" +
    "ଆଉ ଥରେ|ଆଉଥରେ|ପୁଣି|ପୁଣି ଥରେ|ଆଉ ଥରେ କର|au thare|aau thare|authare|puni",
);
const done = phrases(
  "done|all done|finished|thats it|చాలు|అయిపోయింది|ముగించు|ముగించండి|డన్|chaalu|" +
    "बस|हो गया|खत्म करो|ख़त्म करो|डन|ho gaya|முடிந்தது|முடி|போதும்|டன்|podhum|ಮುಗಿದಿದೆ|ಮುಗಿಸಿ|ಸಾಕು|ಡನ್|saaku|" +
    "শেষ|হয়ে গেছে|হয়ে গেল|যথেষ্ট|shesh|sesh|hoye geche|" +
    "झालं|झाले|झालंय|संपलं|पुरे|बस झालं|zala|jhala|sampala|sampal|" +
    "થઈ ગયું|પૂરું|પૂરું થયું|બસ|થયું|thai gayu|puru|bas|" +
    "മതി|കഴിഞ്ഞു|തീർന്നു|mathi|kazhinju|theernnu|" +
    "ਹੋ ਗਿਆ|ਮੁੱਕ ਗਿਆ|ਬੱਸ|ਹੋ ਗਇਆ|ho gya|mukk gaya|" +
    "ଶେଷ|ସରିଲା|ହୋଇଗଲା|ବାସ୍|sesh hela|sarila|hoigala",
);

export const symptom = new RegExp(
  [
    /\b(pains?|painful|hurt(?:s|ing)?|dizzy|dizziness|light[- ]?headed|faint(?:ing)?|injur(?:y|ed)|sick|can[’' ]?t breathe|cannot breathe|noppi|noppiga|dard|chakkar|novu)\b|నొప్పి|నొప్పు|దెబ్బ|తల ?తిరుగ|दर्द|चक्कर|வலி|தலை ?சுற்ற|ನೋವ|ನೋಯ|ತಲೆ ?ಸುತ್ತ/
      .source,
    /ব্যথা|ব্যাথা|মাথা ?ঘুর|মাথা ?ঘোর|চোট|শ্বাসকষ্ট|শ্বাস নিতে কষ্ট|\b(?:byatha|betha|matha ghurche)\b/
      .source,
    /दुखत|दुखण|दुखल|वेदना|चक्कर|गरगर|दुखापत|श्वास घ्यायला त्रास|\b(?:dukhtay|dukhtoy|dukhat|dukhte|dukhta|chakkar)\b/
      .source,
    /દુખે|દુઃખે|દુખા|દર્દ|પીડા|ચક્કર|ઈજા|શ્વાસ લેવામાં તકલીફ|\b(?:dukhe|dukhavo|chakkar aave)\b/
      .source,
    /വേദന|നോവുന്നു|തല ?ചുറ്റ|പരിക്ക്|ശ്വാസം ?മുട്ട|ശ്വാസമെടുക്കാൻ ബുദ്ധിമുട്ട്|\b(?:vedana|vedanikkunnu|thala karangunnu|thala chuttunnu)\b/
      .source,
    /ਦਰਦ|ਪੀੜ|ਚੱਕਰ|ਚੋਟ|ਸੱਟ|ਸਾਹ ਲੈਣ ਵਿੱਚ ਮੁਸ਼ਕਲ|ਸਾਹ ਨਹੀਂ ਆ|\b(?:peerh|chakkar aa rahe)\b/
      .source,
    /ଯନ୍ତ୍ରଣା|ଦରଜ|ବଥା|ବ୍ୟଥା|ମୁଣ୍ଡ ?ବୁଲ|ମୁଣ୍ଡ ?ଘୂର|ଆଘାତ|ନିଶ୍ୱାସ ନେବାରେ କଷ୍ଟ|\b(?:jantrana|yantrana|daraja|munda buluchi)\b/
      .source,
  ].join("|"),
  "iu",
);

// Use the same normalization for the local lexicon and transcript, including
// decomposed nukta letters. Only control commands can interrupt a longer reply.
function spokenPhrase(...groups: string[]) {
  return new RegExp(
    `(?:^| )(?:${groups.join("|").normalize("NFKC")})(?: |$)`,
    "u",
  );
}

const stop = spokenPhrase(
  "stop|i(?:m| am) done|ఆపు|ఆపండి|ఆపేయ్|ఆపేయి|ఆపేద్దాం|ఆపేయండి|ఆపెయ్|స్టాప్|aapu|aapandi|aapey|रुको|रुकिए|रुकें|रुक जाओ|बंद करो|रोक दो|स्टॉप|ruko|ruk jao|band karo|நிறுத்து|நிறுத்தவும்|நிறுத்துங்கள்|நிறுத்துங்க|ஸ்டாப்|niruthu|niruthunga|ನಿಲ್ಲಿಸಿ|ನಿಲ್ಲಿಸು|ಸ್ಟಾಪ್|nillisi|nillisu",
  "থামো|থামুন|থাম|থামান|বন্ধ করুন|বন্ধ করো|বন্ধ কর|স্টপ|thamo|thamun|bondho koro|bondho korun",
  "थांब|थांबा|थांबवा|बंद करा|बंद कर|संपवा|thamba|thamb|thambva|band kara",
  "રોકો|બંધ કરો|અટકાવો|થોભો|સ્ટોપ|roko|bandh karo|atkavo|thobho",
  "നിർത്തൂ|നിർത്തു|നിർത്തുക|നിര്ത്തൂ|നിര്ത്തു|നിര്ത്തുക|നിറുത്തൂ|അവസാനിപ്പിക്കൂ|സ്റ്റോപ്പ്|nirthu|nirthoo|nirthuka|nirththu|niruthu",
  "ਰੁਕੋ|ਰੋਕੋ|ਰੁਕ|ਬੰਦ ਕਰੋ|ਬੰਦ ਕਰ|ਰੋਕ ਦਿਓ|ਸਟਾਪ|ਸਟੌਪ|rok do|band kro",
  "ରୁହନ୍ତୁ|ରୁହ|ଅଟକାଅ|ବନ୍ଦ କର|ବନ୍ଦ କରନ୍ତୁ|ଶେଷ କର|ଷ୍ଟପ୍|ruhantu|ruha|band kara|banda kara|band karantu|banda karantu",
);
const endSession =
  /^(?:(?:yes|no|okay|please|lets|can we|i want to|i need to) )*(?:end|finish|exit)(?: (?:it|this|(?:the |this |my )?(?:workout|session|(?:hand )?test)))?(?: now| here)?(?: please)?$/u;
const mute = spokenPhrase(
  "mute|quiet|silence|go silent|no voice|dont speak|dont talk|(?:turn|switch) off (?:the )?(?:mic|microphone|voice|hands free)|(?:mic|microphone|voice|hands free) off|మ్యూట్|మాట్లాడకు|మైక్ ఆఫ్|म्यूट|चुप रहो|बोलना बंद|பேசாதே|மியூட்|ಮ್ಯೂಟ್|ಮಾತನಾಡಬೇಡಿ",
  "মিউট|চুপ থাকুন|কথা বলো না|chup thakun",
  "म्यूट करा|बोलू नका|शांत बसा|bolu naka",
  "મ્યૂટ|મ્યુટ|બોલશો નહીં|ચૂપ રહો|bolsho nahi",
  "മ്യൂട്ട്|സംസാരിക്കരുത്|മിണ്ടരുത്|mindaruthu",
  "ਮਿਊਟ|ਚੁੱਪ ਕਰੋ|ਨਾ ਬੋਲੋ|chup karo",
  "ମ୍ୟୁଟ୍|କଥା କୁହ ନାହିଁ",
);
const pause = spokenPhrase(
  "pause|hold on|wait|ఆగు|ఆగండి|పాజ్|aagu|aagandi|ठहरो|पॉज़|பொறு|காத்திரு|ತಡಿ|ಕಾಯಿರಿ",
  "অপেক্ষা করুন|অপেক্ষা করো|একটু অপেক্ষা|একটু দাঁড়ান|পজ|opekkha korun|opekkha koro",
  "विराम|थोडा विराम|पॉज|viram|viraam",
  "રાહ જુઓ|જરા રાહ જુઓ|પોઝ|raah juo|rah juo",
  "കാത്തിരിക്കൂ|കാത്തിരിക്കുക|കാത്തിരിക്ക്|പോസ്|kaathirikku|kathirikku",
  "ਉਡੀਕੋ|ਉਡੀਕ ਕਰੋ|ਠਹਿਰੋ|ਪੌਜ਼|udeeko|udiko|udeek karo",
  "ଅପେକ୍ଷା କର|ଅପେକ୍ଷା କରନ୍ତୁ|ଟିକେ ଅପେକ୍ଷା|ପଜ୍|apeksha kara|apekhya kara|apekshya kara",
);
const negatedControl = new RegExp(
  [
    "থামবেন না|থামো না|থামুন না|বন্ধ করবেন না|thamo na",
    "थांबू नका|थांबू नको|बंद करू नका|thambu naka",
    "રોકશો નહીં|રોકો નહીં|બંધ ન કરો|roko nahi",
    "നിർത്തരുത്|നിർത്തണ്ട|നിർത്തല്ലേ|nirtharuthu|nirthanda",
    "ਨਾ ਰੁਕੋ|ਰੁਕੋ ਨਾ|ਨਾ ਰੋਕੋ|ਬੰਦ ਨਾ ਕਰੋ|na ruko|ruko na",
    "ରୁହନ୍ତୁ ନାହିଁ|ରୁହ ନାହିଁ|ବନ୍ଦ କର ନାହିଁ|ବନ୍ଦ କରନ୍ତୁ ନାହିଁ|ruha nahi",
  ]
    .join("|")
    .normalize("NFKC"),
  "gu",
);
const shortRest =
  /^(?:i need |can i have |take |give me )?(?:a )?(?:short |quick |(?:30|thirty) seconds? )?(?:rest|break)(?: now| here| for (?:30|thirty) seconds?)?$/u;
const localRest = phrases(
  "విరామం|విశ్రాంతి|బ్రేక్|రెస్ట్|ब्रेक|आराम|aaram|ஓய்வு|பிரேக்|ವಿಶ್ರಾಂತಿ|ಬ್ರೇಕ್|" +
    "বিশ্রাম|বিরতি|ব্রেক|বিশ্রাম চাই|bishram|biroti|" +
    "विश्रांती|विश्रांती हवी|आराम हवा|vishranti|" +
    "આરામ|વિરામ|બ્રેક|આરામ જોઈએ|" +
    "വിശ്രമം|വിശ്രമിക്കാം|ഇടവേള|ബ്രേക്ക്|vishramam|idavela|" +
    "ਆਰਾਮ|ਅਰਾਮ|ਬ੍ਰੇਕ|ਆਰਾਮ ਚਾਹੀਦਾ|aram|" +
    "ବିଶ୍ରାମ|ବିରତି|ବ୍ରେକ୍|ବିଶ୍ରାମ ଦରକାର|bisrama|bishrama|bisram|birati",
);

// Use the actual exercise names on the plan. This lets "stop doing
// dumbbell hammer curls" change the movement without turning a subsequent
// "stop" or report of discomfort into an adjustment.
export const moveWords = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
const movementStop = new RegExp(
  String.raw`\bstop (?:doing )?(?:the )?(?:` +
    moves
      .map(({ name }) => moveWords(name))
      .sort((a, b) => b.length - a.length)
      .join("|") +
    String.raw`)(?:es|s)?\b`,
  "gu",
);

export function voiceCommand(text: string): VoiceCommand | null {
  const words = text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[’'\u200c\u200d]/gu, "")
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, " ")
    .trim();
  if (!words) return "uncertain";
  if (symptom.test(words)) return "stop";
  // Questions about a past interruption must not themselves stop the mic.
  // Match the entire question so a second, explicit command still wins.
  if (
    /^(?:hey |okay )?(?:forma |coach )?why (?:do|did) you (?:stop|pause)(?: listening| talking| responding| the workout)?(?: when i (?:pause|speak|talk)| every now and then| again)?$/u.test(
      words,
    )
  )
    return null;

  // Remove requests to stop the microphone or a movement before deciding
  // whether the speaker also asked to end their entire session.
  const muted = words.replace(
    /\bstop (?:recording|listening|speaking|talking|the mic|hands free)\b|माइक बंद करो|बोलना बंद करो|మైక్ ఆపు|మైక్ ఆపండి|মাইক বন্ধ কর(?:ুন|ো)?|माईक बंद करा|माइक बंद करा|માઇક બંધ કરો|માઈક બંધ કરો|മൈക്ക് നിർത്തൂ|ਮਾਈਕ ਬੰਦ ਕਰੋ|ମାଇକ୍? ବନ୍ଦ କର(?:ନ୍ତୁ)?|ଚୁପ୍ ରୁହ(?:ନ୍ତୁ)?|chup ruha(?:ntu)?|(?:mic|mike) (?:bandh? kar[ao]|bondho koro)/gu,
    "mute",
  );
  const targets = muted
    .replace(movementStop, "")
    .replace(
      /\bstop (?:doing )?(?:jump(?:ing|s)?|squats?|push ?ups?|lunges?|high knees|arm raises?|(?:standing )?(?:biceps? )?curls?|(?:t ?bar )?rows?|(?:lat )?pull ?downs?)\b/gu,
      "",
    );
  const unnegated = targets
    .replace(negatedControl, "")
    .replace(
      /\b(?:dont|don t|do not|not|never|wont|shouldnt|should not|dont want to|do not want to) (?:stop|end|finish|pause|resume|continue|mute|exit|done|start|go|skip (?:the )?(?:rest|break)|repeat|again|reset|restart)\b|(?:stop|స్టాప్) (?:వద్దు|చేయకు|చేయద్దు|చేయవద్దు|vaddu|mat karo)|ఆపొద్దు|ఆపద్దు|ఆపకండి|मत रुको|मत रोक(?:ो)?|बंद मत करो|band mat karo/gu,
      "",
    );
  const command = words
    .replace(/^(?:(?:hey )?(?:forma|coach) |please )+/u, "")
    .replace(/(?: (?:please|coach|forma))+$/u, "");
  if (
    stop.test(unnegated) ||
    endSession.test(unnegated) ||
    (targets !== muted &&
      endSession.test(unnegated.trimStart().replace(/^and /, ""))) ||
    done.has(command)
  )
    return "stop";
  if (mute.test(unnegated)) return "mute";
  if (unnegated !== targets) return "uncertain";
  // "Pause Squat" is also an exercise name. Standalone pause still wins.
  const controls = words.replace(
    /\b(?:no|skip|avoid|remove|stop(?: doing)?) (?:the )?pause squats?\b/g,
    "",
  );
  if (pause.test(controls)) return "pause";
  if (
    /^(?:hold (?:on|up)(?: a (?:sec|second|moment))?|give me a (?:moment|sec|second)|hang on|wait a (?:minute|second)|freeze the count|hold the count)$/.test(
      command,
    )
  )
    return "pause";
  if (
    /^(?:lets wrap it up|thats (?:all|enough) for today|end it here|im finished for today|lets end it here)$/.test(
      command,
    )
  )
    return "stop";
  if (
    /^(?:give me a breather|i (?:need|want) (?:a |a quick |a short )?(?:breather|break|rest)|let me catch my breath|lets take (?:a |a short )?(?:breather|break)|can (?:i|we) (?:take|have) a (?:quick |short )?(?:break|breather))$/.test(
      command,
    )
  )
    return "rest";
  if (
    /^(?:turn (?:the )?(?:voice|microphone|mic) off|go quiet|give me some quiet|please be quiet|be quiet)$/.test(
      command,
    )
  )
    return "mute";
  if (shortRest.test(command) || localRest.has(command)) return "rest";

  // A qualified answer ("okay, but skip squats") is a correction, never
  // consent. Leave those and code-switched time budgets to the interpreter.
  const agreement =
    /^(?:sounds good|that works for me|yes lets do that|go with that|lets go with that|yes go ahead|that sounds good|yes thats fine)$/.test(
      command,
    );
  if (
    agreement ||
    /^(?:im ready to continue|lets keep going|lets carry on|lets get back to it|im ready to resume|keep counting)$/.test(
      command,
    ) ||
    accept.has(command) ||
    decline.has(command) ||
    resume.has(command) ||
    repeat.has(command)
  ) {
    if (/[?？]/u.test(text)) return "uncertain";
    if (accept.has(command) || agreement) return "accept";
    if (decline.has(command)) return "decline";
    if (repeat.has(command)) return "repeat";
    return "resume";
  }
  if (
    /^(?:maybe|unsure|not sure|i dont know|not yet|not okay|not ok|not yes|yes maybe)$/u.test(
      words,
    )
  )
    return "uncertain";
  // Also catches a speaker correcting an answer mid-sentence ("yes, no").
  if (
    words
      .split(" ")
      .every(
        (word) =>
          accept.has(word) ||
          decline.has(word) ||
          resume.has(word) ||
          repeat.has(word) ||
          done.has(word) ||
          word === "or" ||
          word === "and" ||
          word === "but",
      )
  )
    return "uncertain";
  return null;
}
