const $ = id => document.getElementById(id);
const storageKey = 'recipie-log-recipes';
let recipes = [];
try {
  recipes = JSON.parse(localStorage.getItem(storageKey) || '[]');
  if (!Array.isArray(recipes)) throw new Error('Invalid recipe data');
} catch {
  recipes = [];
  $('status').textContent = 'Saved recipes could not be loaded.';
}
const selected = new Set();
const recipesPerPage = 3;
let recipePage = 1;
const editor = $('editor');
const form = $('recipe-form');
const recipeSearch = $('recipe-search');
const recipeFilters = ['type', 'sweetness', 'spice'].map(field => {
  const select = $('filter-' + field);
  for (const option of [...form.elements[field].options].slice(1)) select.append(option.cloneNode(true));
  return { field, select };
});
const timeFilter = $('filter-time');
let matchingRecipes = [];
const deleteDialog = $('delete-dialog');
let editingId;
let deletingId;

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function recipeMetadata(recipe) {
  return [
    recipe.type, recipe.time && recipe.time + ' min',
    recipe.servings && 'Serves ' + recipe.servings,
    recipe.calories && recipe.calories + ' kcal per serving',
    recipe.spice && 'Spice: ' + recipe.spice,
    recipe.sweetness && 'Sweetness: ' + recipe.sweetness
  ].filter(Boolean).join(' · ');
}

function recipeIndicators(recipe) {
  const dietColors = { Vegetarian: 'green', Vegan: 'green', 'Non-vegetarian': 'red' };
  const spiceColors = { Mild: 'green', Medium: 'amber', Hot: 'red', 'Extra hot': 'red' };
  const entries = [
    [recipe.type, dietColors[recipe.type]],
    [recipe.spice && 'Spice: ' + recipe.spice, spiceColors[recipe.spice]],
    [recipe.time && recipe.time + ' min', 'blue'],
    [recipe.servings && 'Serves ' + recipe.servings],
    [recipe.calories !== '' && recipe.calories != null && recipe.calories + ' kcal per serving'],
    [recipe.sweetness && 'Sweetness: ' + recipe.sweetness, 'plum']
  ];
  const indicators = element('ul', undefined, 'recipe-indicators');
  for (const [label, color = 'neutral'] of entries) {
    if (!label) continue;
    const indicator = element('li', label);
    indicator.dataset.color = color;
    indicators.append(indicator);
  }
  return indicators;
}

function persist(next) {
  localStorage.setItem(storageKey, JSON.stringify(next));
  recipes = next;
}

function updateSelection() {
  const all = $('select-all');
  all.closest('label').hidden = matchingRecipes.length === 0;
  $('selection-bar').hidden = matchingRecipes.length === 0 && selected.size === 0;
  const matchingSelected = matchingRecipes.filter(recipe => selected.has(recipe.id)).length;
  all.checked = matchingRecipes.length > 0 && matchingSelected === matchingRecipes.length;
  all.indeterminate = matchingSelected > 0 && !all.checked;
  $('selected-count').textContent = selected.size ? selected.size + ' selected' : '';
  const exportButton = $('export');
  exportButton.hidden = exportButton.disabled = selected.size === 0;
  for (const checkbox of $('recipes').querySelectorAll('input')) {
    checkbox.checked = selected.has(checkbox.value);
  }
}

function render() {
  const query = recipeSearch.value.trim().toLocaleLowerCase();
  const words = query ? query.split(/\s+/) : [];
  const activeFilters = recipeFilters.filter(({ select }) => select.value);
  const maxTime = Number(timeFilter.value);
  const filtering = Boolean(words.length || activeFilters.length || maxTime);
  matchingRecipes = recipes.filter(recipe => {
    const searchable = (recipe.title + ' ' + (recipe.description || '')).toLocaleLowerCase();
    return words.every(word => searchable.includes(word)) &&
      activeFilters.every(({ field, select }) => recipe[field] === select.value) &&
      (!maxTime || (Number(recipe.time) > 0 && Number(recipe.time) <= maxTime));
  });
  $('count').textContent = filtering ? matchingRecipes.length + ' of ' + recipes.length + ' recipes' :
    recipes.length + (recipes.length === 1 ? ' recipe' : ' recipes');
  $('clear-filters').hidden = !filtering;
  $('select-all-label').textContent = filtering ? 'Select all matches' : 'Select all';
  $('empty').hidden = recipes.length > 0;
  $('no-matches').hidden = recipes.length === 0 || matchingRecipes.length > 0;
  const pageCount = Math.max(1, Math.ceil(matchingRecipes.length / recipesPerPage));
  recipePage = Math.min(recipePage, pageCount);
  const start = (recipePage - 1) * recipesPerPage;
  $('recipe-pagination').hidden = pageCount === 1;
  $('recipe-page').textContent = 'Page ' + recipePage + ' of ' + pageCount;
  $('previous-page').disabled = recipePage === 1;
  $('next-page').disabled = recipePage === pageCount;
  $('recipes').replaceChildren(...matchingRecipes.slice(start, start + recipesPerPage).map(recipe => {
    const row = element('li', undefined, 'recipe');
    const checkbox = element('input');
    checkbox.type = 'checkbox';
    checkbox.value = recipe.id;
    checkbox.setAttribute('aria-label', 'Select ' + recipe.title);
    checkbox.addEventListener('change', () => {
      if (checkbox.checked) selected.add(recipe.id);
      else selected.delete(recipe.id);
      updateSelection();
    });
    const copy = element('div', undefined, 'recipe-copy');
    copy.append(element('h3', recipe.title));
    const meta = recipeMetadata(recipe);
    if (meta) copy.append(element('p', meta, 'meta'));
    const indicators = recipeIndicators(recipe);
    if (indicators.childElementCount) copy.append(indicators);
    const actions = element('div', undefined, 'actions');
    for (const [name, action] of [['View', viewRecipe], ['Edit', editRecipe], ['Delete', confirmDelete]]) {
      const button = element('button', name);
      button.type = 'button';
      button.setAttribute('aria-label', name + ' ' + recipe.title);
      button.addEventListener('click', () => action(recipe));
      actions.append(button);
    }
    row.append(checkbox, copy, actions);
    return row;
  }));
  updateSelection();
}

function editRecipe(recipe) {
  form.reset();
  $('form-error').textContent = '';
  editingId = recipe?.id;
  $('editor-title').textContent = recipe ? 'Edit recipe' : 'Add recipe';
  for (const field of form.querySelectorAll('[name]')) {
    const value = recipe?.[field.name];
    field.value = Array.isArray(value) ? value.join('\n') : value ?? '';
  }
  editor.showModal();
  form.elements.title.focus();
}

function viewRecipe(recipe) {
  $('detail-title').textContent = recipe.title;
  const content = $('detail-content');
  content.replaceChildren();
  const meta = recipeMetadata(recipe);
  if (meta) content.append(element('p', meta, 'meta'));
  if (recipe.description) content.append(element('p', recipe.description));
  for (const [heading, tag, items] of [['Ingredients', 'ul', recipe.ingredients], ['Steps', 'ol', recipe.steps]]) {
    const list = element(tag);
    list.append(...items.map(item => element('li', item)));
    content.append(element('h3', heading), list);
  }
  $('detail').showModal();
}

function confirmDelete(recipe) {
  deletingId = recipe.id;
  deleteDialog.returnValue = '';
  $('delete-copy').textContent = '“' + recipe.title + '” will be removed from your cookbook.';
  deleteDialog.showModal();
}

deleteDialog.addEventListener('close', () => {
  if (deleteDialog.returnValue !== 'delete') return;
  try {
    persist(recipes.filter(recipe => recipe.id !== deletingId));
    selected.delete(deletingId);
    render();
    $('status').textContent = 'Recipe deleted.';
    ($('recipes').querySelector('button') || $('add')).focus();
  } catch {
    $('status').textContent = 'Could not delete the recipe. Check that browser storage is available.';
  }
});

form.addEventListener('submit', event => {
  event.preventDefault();
  const recipe = Object.fromEntries([...new FormData(form)].map(([key, value]) => [key, value.trim()]));
  for (const key of ['ingredients', 'steps']) {
    recipe[key] = recipe[key].split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  }
  const missing = ['title', 'ingredients', 'steps'].find(key => !recipe[key].length);
  if (missing) {
    $('form-error').textContent = 'Enter a title, at least one ingredient, and at least one step.';
    form.elements[missing].focus();
    return;
  }
  recipe.id = editingId || globalThis.crypto?.randomUUID?.() || Date.now() + '-' + Math.random();
  try {
    persist(editingId ? recipes.map(existing => existing.id === editingId ? recipe : existing) : [recipe, ...recipes]);
  } catch {
    $('form-error').textContent = 'Could not save the recipe. Check that browser storage is available.';
    return;
  }
  editor.close();
  if (!editingId) recipePage = 1;
  render();
  $('status').textContent = 'Recipe saved.';
  $('add').focus();
});

$('add').addEventListener('click', () => editRecipe());
$('previous-page').addEventListener('click', () => {
  recipePage -= 1;
  render();
});
$('next-page').addEventListener('click', () => {
  recipePage += 1;
  render();
});
$('select-all').addEventListener('change', event => {
  for (const recipe of matchingRecipes) {
    if (event.target.checked) selected.add(recipe.id);
    else selected.delete(recipe.id);
  }
  updateSelection();
});

function refreshRecipeFilters() {
  recipePage = 1;
  render();
}

$('recipe-filters').addEventListener('input', refreshRecipeFilters);
const filterLayout = $('filter-layout');
filterLayout.addEventListener('click', () => {
  const onLeft = $('recipe-browser').classList.toggle('filters-on-left');
  filterLayout.setAttribute('aria-pressed', String(onLeft));
});
$('clear-filters').addEventListener('click', () => {
  recipeSearch.value = '';
  timeFilter.value = '';
  for (const { select } of recipeFilters) select.value = '';
  refreshRecipeFilters();
  recipeSearch.focus();
});
document.querySelectorAll('[data-close]').forEach(button => {
  button.addEventListener('click', () => button.closest('dialog').close());
});

const theme = $('theme');
theme.setAttribute('aria-checked', String(document.documentElement.dataset.theme === 'dark'));
theme.addEventListener('click', () => {
  const dark = theme.getAttribute('aria-checked') !== 'true';
  const value = dark ? 'dark' : 'light';
  document.documentElement.dataset.theme = value;
  theme.setAttribute('aria-checked', String(dark));
  try { localStorage.setItem('recipie-theme', value); } catch {}
});

const burnerSound = $('burner-sound');
const burnerAudio = $('burner-audio');
const soundPreviewKey = 'recipie-sound-preview-played';
let previewPending = true;
let previewTimer;
try { previewPending = localStorage.getItem(soundPreviewKey) !== 'true'; } catch {}

function stopCookingSound() {
  clearTimeout(previewTimer);
  burnerAudio.pause();
  burnerSound.setAttribute('aria-pressed', 'false');
}

async function playCookingSound() {
  burnerSound.disabled = true;
  try {
    if (previewPending) burnerAudio.currentTime = 0;
    await burnerAudio.play();
    burnerSound.setAttribute('aria-pressed', 'true');
    if (previewPending) {
      previewPending = false;
      try { localStorage.setItem(soundPreviewKey, 'true'); } catch {}
      previewTimer = setTimeout(stopCookingSound, 5000);
    }
  } finally {
    burnerSound.disabled = false;
  }
}

function playCookingSoundOnRequest() {
  playCookingSound().catch(() => {
    $('status').textContent = 'Cooking sound could not be played.';
  });
}

burnerSound.addEventListener('click', () => {
  if (burnerSound.getAttribute('aria-pressed') === 'true') stopCookingSound();
  else playCookingSoundOnRequest();
});

if (previewPending) {
  playCookingSound().catch(error => {
    if (error.name !== 'NotAllowedError') return;
    document.addEventListener('click', event => {
      if (previewPending && !burnerSound.contains(event.target)) playCookingSoundOnRequest();
    }, { once: true });
  });
}

$('export').addEventListener('click', () => {
  try {
    const chosen = recipes.filter(recipe => selected.has(recipe.id));
    const pdf = makeRecipePdf(chosen, recipeMetadata);
    const url = URL.createObjectURL(pdf);
    const link = element('a');
    link.href = url;
    link.download = 'My Recipe.pdf';
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    $('status').textContent = '';
  } catch {
    $('status').textContent = 'Could not export the PDF. Try selecting fewer recipes.';
  }
});

const layoutButtons = $('recipe-layout').querySelectorAll('button');

function setRecipeLayout(layout) {
  $('recipes').dataset.layout = layout;
  for (const button of layoutButtons) {
    button.setAttribute('aria-pressed', String(button.dataset.layout === layout));
  }
}

try {
  setRecipeLayout(localStorage.getItem('recipie-layout') === 'list' ? 'list' : 'grid');
} catch {}
for (const button of layoutButtons) {
  button.addEventListener('click', () => {
    const layout = button.dataset.layout;
    setRecipeLayout(layout);
    try { localStorage.setItem('recipie-layout', layout); } catch {}
  });
}

render();


