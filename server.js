const express = require('express');
const mongoose = require('mongoose');
const multer = require('multer');
const cors = require('cors');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3001;

// =============================================
// CONFIGURAÇÃO
// =============================================
app.use(cors());
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// MongoDB Connection
const MONGODB_URI = process.env.MONGODB_URI || 'SUA_STRING_DE_CONEXAO_AQUI';

mongoose.connect(MONGODB_URI)
  .then(() => console.log('✅ MongoDB conectado com sucesso!'))
  .catch(err => console.error('❌ Erro ao conectar MongoDB:', err));

// =============================================
// SCHEMAS
// =============================================
const documentoSchema = new mongoose.Schema({
  nome: String,
  tipo: String, // 'rg', 'cpf', 'comprovante_endereco', 'historico_escolar'
  dados: String, // base64
  mimeType: String,
  tamanho: Number,
  uploadedAt: { type: Date, default: Date.now }
});

const matriculaSchema = new mongoose.Schema({
  // Dados do Aluno
  nomeAluno: { type: String, required: true },
  dataNascimento: String,
  cpfAluno: String,
  rgAluno: String,
  emailAluno: String,
  telefoneAluno: String,
  enderecoAluno: String,
  
  // Dados do Responsável
  nomeResponsavel: String,
  cpfResponsavel: String,
  emailResponsavel: String,
  telefoneResponsavel: String,
  
  // Dados Escolares
  serieDesejada: String,
  turno: String,
  escolaAnterior: String,
  
  // Documentos
  documentos: [documentoSchema],
  
  // Controle
  status: { 
    type: String, 
    enum: ['pendente', 'em_analise', 'aprovada', 'reprovada'],
    default: 'pendente' 
  },
  observacoes: String,
  criadoEm: { type: Date, default: Date.now },
  atualizadoEm: { type: Date, default: Date.now }
});

const Matricula = mongoose.model('Matricula', matriculaSchema);

// Admin Schema simples
const adminSchema = new mongoose.Schema({
  usuario: String,
  senha: String // Em produção real use bcrypt!
});
const Admin = mongoose.model('Admin', adminSchema);

// =============================================
// MULTER - Upload de arquivos
// =============================================
const storage = multer.memoryStorage();
const upload = multer({ 
  storage,
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB por arquivo
  fileFilter: (req, file, cb) => {
    const allowed = ['image/jpeg', 'image/png', 'image/jpg', 'application/pdf'];
    if (allowed.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Formato não permitido. Use JPG, PNG ou PDF.'));
    }
  }
});

// =============================================
// ROTAS PÚBLICAS
// =============================================

// Health check
app.get('/', (req, res) => {
  res.json({ status: 'ok', mensagem: 'API Sistema de Matrículas COC rodando!' });
});

// Submeter matrícula
app.post('/api/matriculas', upload.fields([
  { name: 'doc_rg', maxCount: 1 },
  { name: 'doc_cpf', maxCount: 1 },
  { name: 'doc_endereco', maxCount: 1 },
  { name: 'doc_historico', maxCount: 1 }
]), async (req, res) => {
  try {
    const dados = req.body;
    const arquivos = req.files || {};
    
    // Processar documentos enviados
    const documentos = [];
    const mapeamento = {
      'doc_rg': { nome: 'RG', tipo: 'rg' },
      'doc_cpf': { nome: 'CPF', tipo: 'cpf' },
      'doc_endereco': { nome: 'Comprovante de Endereço', tipo: 'comprovante_endereco' },
      'doc_historico': { nome: 'Histórico Escolar', tipo: 'historico_escolar' }
    };

    for (const [campo, info] of Object.entries(mapeamento)) {
      if (arquivos[campo] && arquivos[campo][0]) {
        const arquivo = arquivos[campo][0];
        documentos.push({
          nome: info.nome,
          tipo: info.tipo,
          dados: arquivo.buffer.toString('base64'),
          mimeType: arquivo.mimetype,
          tamanho: arquivo.size
        });
      }
    }

    const matricula = new Matricula({
      nomeAluno: dados.nomeAluno,
      dataNascimento: dados.dataNascimento,
      cpfAluno: dados.cpfAluno,
      rgAluno: dados.rgAluno,
      emailAluno: dados.emailAluno,
      telefoneAluno: dados.telefoneAluno,
      enderecoAluno: dados.enderecoAluno,
      nomeResponsavel: dados.nomeResponsavel,
      cpfResponsavel: dados.cpfResponsavel,
      emailResponsavel: dados.emailResponsavel,
      telefoneResponsavel: dados.telefoneResponsavel,
      serieDesejada: dados.serieDesejada,
      turno: dados.turno,
      escolaAnterior: dados.escolaAnterior,
      documentos
    });

    await matricula.save();
    
    res.status(201).json({ 
      sucesso: true, 
      mensagem: 'Matrícula enviada com sucesso!',
      id: matricula._id,
      protocolo: matricula._id.toString().slice(-8).toUpperCase()
    });

  } catch (error) {
    console.error('Erro ao salvar matrícula:', error);
    res.status(500).json({ sucesso: false, mensagem: 'Erro ao processar matrícula: ' + error.message });
  }
});

// =============================================
// ROTAS ADMIN
// =============================================

// Login admin
app.post('/api/admin/login', async (req, res) => {
  try {
    const { usuario, senha } = req.body;
    
    // Credenciais hardcoded por simplicidade (pode mudar aqui)
    const ADMIN_USER = process.env.ADMIN_USER || 'admin';
    const ADMIN_PASS = process.env.ADMIN_PASS || 'coc2025';
    
    if (usuario === ADMIN_USER && senha === ADMIN_PASS) {
      // Token simples (em produção use JWT)
      const token = Buffer.from(`${usuario}:${Date.now()}`).toString('base64');
      res.json({ sucesso: true, token });
    } else {
      res.status(401).json({ sucesso: false, mensagem: 'Credenciais inválidas' });
    }
  } catch (error) {
    res.status(500).json({ sucesso: false, mensagem: error.message });
  }
});

// Middleware de autenticação simples
const authMiddleware = (req, res, next) => {
  const auth = req.headers.authorization;
  if (!auth) {
    return res.status(401).json({ mensagem: 'Token não fornecido' });
  }
  // Validação simples - em produção use JWT
  try {
    const token = auth.replace('Bearer ', '');
    const decoded = Buffer.from(token, 'base64').toString();
    if (decoded.startsWith('admin:')) {
      next();
    } else {
      res.status(401).json({ mensagem: 'Token inválido' });
    }
  } catch {
    res.status(401).json({ mensagem: 'Token inválido' });
  }
};

// Listar matrículas (sem dados binários para não sobrecarregar)
app.get('/api/admin/matriculas', authMiddleware, async (req, res) => {
  try {
    const { status, busca, page = 1, limit = 20 } = req.query;
    
    let filtro = {};
    if (status && status !== 'todos') filtro.status = status;
    if (busca) {
      filtro.$or = [
        { nomeAluno: { $regex: busca, $options: 'i' } },
        { cpfAluno: { $regex: busca, $options: 'i' } },
        { emailAluno: { $regex: busca, $options: 'i' } }
      ];
    }

    const total = await Matricula.countDocuments(filtro);
    const matriculas = await Matricula.find(filtro)
      .select('-documentos.dados') // Não retorna o binário na listagem
      .sort({ criadoEm: -1 })
      .skip((page - 1) * limit)
      .limit(parseInt(limit));

    res.json({ sucesso: true, matriculas, total, pagina: parseInt(page) });
  } catch (error) {
    res.status(500).json({ sucesso: false, mensagem: error.message });
  }
});

// Detalhes de uma matrícula (sem binários)
app.get('/api/admin/matriculas/:id', authMiddleware, async (req, res) => {
  try {
    const matricula = await Matricula.findById(req.params.id)
      .select('-documentos.dados');
    
    if (!matricula) return res.status(404).json({ mensagem: 'Matrícula não encontrada' });
    res.json({ sucesso: true, matricula });
  } catch (error) {
    res.status(500).json({ sucesso: false, mensagem: error.message });
  }
});

// Baixar documento específico
app.get('/api/admin/matriculas/:id/documentos/:docId', authMiddleware, async (req, res) => {
  try {
    const matricula = await Matricula.findById(req.params.id);
    if (!matricula) return res.status(404).json({ mensagem: 'Matrícula não encontrada' });
    
    const doc = matricula.documentos.id(req.params.docId);
    if (!doc) return res.status(404).json({ mensagem: 'Documento não encontrado' });
    
    const buffer = Buffer.from(doc.dados, 'base64');
    
    res.set({
      'Content-Type': doc.mimeType,
      'Content-Disposition': `attachment; filename="${doc.tipo}_${matricula.nomeAluno.replace(/\s+/g, '_')}.${doc.mimeType.split('/')[1]}"`,
      'Content-Length': buffer.length
    });
    
    res.send(buffer);
  } catch (error) {
    res.status(500).json({ sucesso: false, mensagem: error.message });
  }
});

// Visualizar documento (inline, sem download forçado)
app.get('/api/admin/matriculas/:id/documentos/:docId/visualizar', authMiddleware, async (req, res) => {
  try {
    const matricula = await Matricula.findById(req.params.id);
    if (!matricula) return res.status(404).json({ mensagem: 'Matrícula não encontrada' });
    
    const doc = matricula.documentos.id(req.params.docId);
    if (!doc) return res.status(404).json({ mensagem: 'Documento não encontrado' });
    
    const buffer = Buffer.from(doc.dados, 'base64');
    
    res.set({
      'Content-Type': doc.mimeType,
      'Content-Disposition': 'inline',
      'Content-Length': buffer.length
    });
    
    res.send(buffer);
  } catch (error) {
    res.status(500).json({ sucesso: false, mensagem: error.message });
  }
});

// Excluir documento
app.delete('/api/admin/matriculas/:id/documentos/:docId', authMiddleware, async (req, res) => {
  try {
    const matricula = await Matricula.findById(req.params.id);
    if (!matricula) return res.status(404).json({ mensagem: 'Matrícula não encontrada' });
    
    matricula.documentos.pull(req.params.docId);
    matricula.atualizadoEm = new Date();
    await matricula.save();
    
    res.json({ sucesso: true, mensagem: 'Documento excluído com sucesso' });
  } catch (error) {
    res.status(500).json({ sucesso: false, mensagem: error.message });
  }
});

// Atualizar status da matrícula
app.patch('/api/admin/matriculas/:id/status', authMiddleware, async (req, res) => {
  try {
    const { status, observacoes } = req.body;
    const matricula = await Matricula.findByIdAndUpdate(
      req.params.id,
      { status, observacoes, atualizadoEm: new Date() },
      { new: true }
    ).select('-documentos.dados');
    
    if (!matricula) return res.status(404).json({ mensagem: 'Matrícula não encontrada' });
    res.json({ sucesso: true, matricula });
  } catch (error) {
    res.status(500).json({ sucesso: false, mensagem: error.message });
  }
});

// Excluir matrícula completa
app.delete('/api/admin/matriculas/:id', authMiddleware, async (req, res) => {
  try {
    await Matricula.findByIdAndDelete(req.params.id);
    res.json({ sucesso: true, mensagem: 'Matrícula excluída com sucesso' });
  } catch (error) {
    res.status(500).json({ sucesso: false, mensagem: error.message });
  }
});

// Estatísticas para o dashboard
app.get('/api/admin/stats', authMiddleware, async (req, res) => {
  try {
    const total = await Matricula.countDocuments();
    const pendentes = await Matricula.countDocuments({ status: 'pendente' });
    const emAnalise = await Matricula.countDocuments({ status: 'em_analise' });
    const aprovadas = await Matricula.countDocuments({ status: 'aprovada' });
    const reprovadas = await Matricula.countDocuments({ status: 'reprovada' });
    
    // Últimas 5 matrículas
    const recentes = await Matricula.find()
      .select('nomeAluno serieDesejada status criadoEm')
      .sort({ criadoEm: -1 })
      .limit(5);

    res.json({ sucesso: true, stats: { total, pendentes, emAnalise, aprovadas, reprovadas }, recentes });
  } catch (error) {
    res.status(500).json({ sucesso: false, mensagem: error.message });
  }
});

// =============================================
// START
// =============================================
app.listen(PORT, () => {
  console.log(`🚀 Servidor rodando na porta ${PORT}`);
  console.log(`🌐 Acesse: http://localhost:${PORT}`);
});
