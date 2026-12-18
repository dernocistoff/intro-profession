// ====== НАСТРОЙКИ САЙТА ======
// 1) Вставьте сюда данные вашего проекта Firebase (инструкция в README.md).
//    Пока apiKey пустой, сайт работает в ДЕМО-режиме и только на localhost.
export const FIREBASE_CONFIG = {
  apiKey: "AIzaSyCUfGvtylXK7c4h5uxcPMBLMvLHv0qLD2U",
  authDomain: "intro-profession.firebaseapp.com",
  databaseURL: "https://intro-profession-default-rtdb.europe-west1.firebasedatabase.app",
  projectId: "intro-profession",
  storageBucket: "intro-profession.firebasestorage.app",
  messagingSenderId: "337212758321",
  appId: "1:337212758321:web:9642cd4d16fe76177db810"
};

// Логин студента превращается в «почту»: ivanov -> ivanov@zachet.local
// (настоящих писем сайт не отправляет). Менять домен нужно и в Firebase при создании пользователей.
export const LOGIN_DOMAIN = "zachet.local";

export const SITE_TITLE = "Введение в профессию";
export const PASS_PERCENT = 60;        // порог «зачтено» в пробном зачёте
export const EXAM_QUESTIONS = 30;      // вопросов в пробном зачёте
export const RANDOM_QUESTIONS = 20;    // вопросов в случайном тесте
