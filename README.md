<div align="center">

<img src="https://capsule-render.vercel.app/api?type=waving&color=0:0369A1,100:0F766E&height=180&section=header&text=Consola%20CMM&fontSize=48&fontColor=ffffff&animation=fadeIn&fontAlignY=38&desc=Consola%20de%20Servi%C3%A7os%20Municipais%20%C2%B7%20Montijo&descAlignY=60&descSize=18" width="100%"/>

**Projeto de PAP: consola interna para uma câmara municipal, com servidor, consola web instalável e aplicação móvel para as equipas no terreno.**

![Node.js](https://img.shields.io/badge/Node.js-339933?style=for-the-badge&logo=nodedotjs&logoColor=white)
![SQLite](https://img.shields.io/badge/SQLite-003B57?style=for-the-badge&logo=sqlite&logoColor=white)
![WebSocket](https://img.shields.io/badge/WebSocket-010101?style=for-the-badge&logo=socketdotio&logoColor=white)
![React Native](https://img.shields.io/badge/React_Native-20232A?style=for-the-badge&logo=react&logoColor=61DAFB)
![Expo](https://img.shields.io/badge/Expo-000020?style=for-the-badge&logo=expo&logoColor=white)
![PWA](https://img.shields.io/badge/PWA-5A0FC8?style=for-the-badge&logo=pwa&logoColor=white)

> ⚠️ **Projeto escolar, simulação.** Não é um sistema oficial do Município do Montijo. As pessoas, contactos, ocorrências e decisões são **fictícios**. A estrutura orgânica, os locais e a legislação são reais.

</div>

---

## 🎓 Contexto

Projeto de **PAP** do curso profissional de **Técnico de Gestão e Programação de Sistemas Informáticos**. As queixas dos munícipes são registadas no atendimento, encaminhadas para a unidade responsável e resolvidas por equipas no terreno, que recebem as tarefas no telemóvel.

---

## ✨ Funcionalidades

| Área | O que faz |
|------|-----------|
| 🔐 **Login por unidade** | Escolhe-se a unidade orgânica, o perfil e o nome. As divisões têm 3 níveis (Chefe de Divisão, Chefe de Unidade, Trabalhador) |
| 📨 **Queixas e ocorrências** | Registo no atendimento, encaminhamento para a unidade certa, envio de equipa, estado, reencaminhamento e encerramento com resposta ao munícipe |
| 👥 **Equipa e assiduidade** | A chefia vê quem está ao serviço, no terreno, de férias, de baixa ou com falta. Registo de entrada e saída |
| 🏗️ **Obras do concelho** | Obras em execução, a aguardar vistoria, concluídas, suspensas e embargadas, em lista e mapa |
| 🗺️ **Mapa do concelho** | Ocorrências e tarefas por unidade, com **Como chegar** (Google Maps ou Mapas da Apple) |
| 🚨 **Proteção Civil (exercício)** | Sala de operações com cargos reais, avisos à população com rascunho e validação, situação de alerta e PMEPC |
| ⚡ **Tempo real** | Notificações instantâneas na consola e no telemóvel, por WebSocket |
| 📱 **Multiplataforma** | Consola instalável (PWA) no computador e app móvel com Expo |

---

## 🛠️ Tecnologia

| Parte | Tecnologia |
|-------|------------|
| Servidor | Node.js, Express 5, `node:sqlite`, WebSocket (`ws`) |
| Base de dados | SQLite (criada automaticamente) |
| Consola (PC) | HTML, CSS e JavaScript, PWA sem frameworks |
| App móvel | React Native com Expo (Expo Router) |

---

## 📸 Capturas

| Escolha da unidade orgânica | Entrada por perfil |
|---|---|
| ![Escolher unidade](docs/screenshots/escolher-unidade.jpg) | ![Login](docs/screenshots/login.jpg) |

## 🚀 Como executar

Requisitos: **Node.js 22.13+**, Chrome ou Edge, e a app **Expo Go** no telemóvel (na mesma rede Wi-Fi).

```bash
# Servidor e consola
cd servidor
npm install
npm start          # abre em http://localhost:3000

# App móvel
cd app-movel
npm install
npx expo start     # lê o QR code com o Expo Go
```

Antes de uma apresentação, `npm run reset` na pasta `servidor` recria os dados de demonstração com as datas do dia.

---

<div align="center">

Feito por **issotuquerias-ai** · 📫 oemaildofernandinho2@gmail.com

</div>
