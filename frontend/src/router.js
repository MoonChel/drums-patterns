import { createRouter, createWebHistory } from 'vue-router'
import EditorPage from './pages/EditorPage.vue'
import LibraryPage from './pages/LibraryPage.vue'

export default createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', component: EditorPage },
    { path: '/library', component: LibraryPage },
    { path: '/library/:folder+', component: LibraryPage },
  ],
})
