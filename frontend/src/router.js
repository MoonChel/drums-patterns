import { createRouter, createWebHistory } from 'vue-router'
import EditorPage from './pages/EditorPage.vue'
import LibraryPage from './pages/LibraryPage.vue'

export default createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', component: LibraryPage },
    { path: '/folder/:folderPath+', component: LibraryPage },
    { path: '/edit/:patternPath+', component: EditorPage },
  ],
})
