const { GoogleGenerativeAI } = require("@google/generative-ai");
const admin = require("firebase-admin");
const express = require("express");

const app = express();
app.use(express.json());

// Rota de status para o Render
app.get("/", (req, res) => {
  res.send("Sentinela-Bash 🚀 ativa - IA rodando");
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Sentinela-Bash rodando na porta ${PORT}`);
});

// Configuração Firebase (Variáveis de Ambiente do Render)
const serviceAccount = JSON.parse(
  process.env.FIREBASE_SERVICE_ACCOUNT_SENTINELA_BASH
);

admin.initializeApp({
  credential: admin.credential.cert(serviceAccount),
  databaseURL: process.env.FIREBASE_DATABASE_URL
});

const db = admin.database();
const fs = admin.firestore();
const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY_SENTINELA_BASH);

// Escuta a fila de perguntas
db.ref("sentinela_bash/fila").on("child_added", async (snapshot) => {
  const data = snapshot.val();
  const id = snapshot.key;

  if (!data?.texto) return;

  try {
    const model = genAI.getGenerativeModel({ model: "gemini-1.5-flash" });
    const result = await model.generateContent(data.texto);
    const resposta = result.response.text();

    // Salva a resposta no Realtime Database (para o Front-end ler)
    await db.ref("sentinela_bash/respostas/" + id).set({
      pergunta: data.texto,
      resposta: resposta,
      data: Date.now()
    });

    // Salva no Firestore (Histórico permanente)
    await fs.collection("sentinela_bash_historico").add({
      usuario: data.usuario || "web",
      pergunta: data.texto,
      resposta: resposta,
      timestamp: admin.firestore.FieldValue.serverTimestamp()
    });

    // Remove da fila após processar
    await snapshot.ref.remove();

    // Limpeza Automática: Remove respostas com mais de 5 minutos
    const cutoff = Date.now() - 5 * 60 * 1000;
    const oldRef = db.ref("sentinela_bash/respostas").orderByChild("data").endAt(cutoff);
    const oldSnap = await oldRef.once("value");

    if (oldSnap.exists()) {
      const updates = {};
      oldSnap.forEach(child => { updates[child.key] = null; });
      await db.ref("sentinela_bash/respostas").update(updates);
    }

  } catch (error) {
    console.error("Erro Sentinela-Bash:", error);
  }
});
