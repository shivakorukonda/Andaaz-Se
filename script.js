
const pages = document.querySelectorAll(".page");
const navLinks = document.querySelectorAll(".nav-link");

const audioFile = document.getElementById("audioFile");
const chooseFile = document.getElementById("chooseFile");
const fileName = document.getElementById("fileName");
const uploadStatus = document.getElementById("uploadStatus");
const audioPreview = document.getElementById("audioPreview");
const recordBtn = document.getElementById("recordBtn");
const stopBtn = document.getElementById("stopBtn");
const generateBtn = document.getElementById("generateBtn");
const homeRecordBtn = document.getElementById("homeRecordBtn");
const generationStatus = document.getElementById("generationStatus");

let mediaRecorder = null;
let audioChunks = [];
let currentStream = null;
let audioUrl = null;
let recordedAudioBlob = null;
let generationTimer = null;
let currentStep = 0;
let currentRecipe = null;
let userRating = 0;
let originalServings = 1;
let selectedServings = 1;
let originalIngredients = [];
let pdfLibraryPromise = null;

const generationMessages = [
  "Uploading your recipe audio...",
  "Understanding your language...",
  "Converting speech into text...",
  "Extracting ingredients and quantities...",
  "Preparing your digital recipe..."
];

/* --------------------------------
   PAGE NAVIGATION
-------------------------------- */

function showPage(pageId) {
  const target = document.getElementById(pageId);

  if (!target) return;

  pages.forEach(page => {
    page.classList.toggle("active", page.id === pageId);
  });

  navLinks.forEach(link => {
    link.classList.toggle(
      "active",
      link.dataset.page === pageId
    );
  });

  window.scrollTo({
    top: 0,
    behavior: "smooth"
  });

  history.replaceState(null, "", "#" + pageId);
}

document.querySelectorAll("[data-page]").forEach(control => {
  control.addEventListener("click", () => {
    showPage(control.dataset.page);
  });
});

/* --------------------------------
   HERO DESCRIPTION ALIGNMENT
-------------------------------- */

function alignHeroDescription() {
  const heading = document.getElementById("home-title");
  const content = document.querySelector(".hero-content");
  const description = document.querySelector(".hero-content p");

  if (!heading || !content || !description) return;

  if (window.innerWidth <= 700) {
    description.style.marginLeft = "auto";
    description.style.marginRight = "auto";
    description.style.width = "100%";
    description.style.textAlign = "center";
    return;
  }

  const headingBox = heading.getBoundingClientRect();
  const contentBox = content.getBoundingClientRect();

  const offset = Math.max(
    0,
    headingBox.left - contentBox.left
  );

  description.style.marginLeft = offset + "px";
  description.style.marginRight = "0";
  description.style.width = `calc(100% - ${offset}px)`;
  description.style.maxWidth = "650px";
  description.style.textAlign = "left";
}

window.addEventListener("load", alignHeroDescription);
window.addEventListener("resize", alignHeroDescription);

/* --------------------------------
   GENERATION PROGRESS
-------------------------------- */

function updateGenerationStep(step) {
  currentStep = step;

  for (let i = 1; i <= 5; i++) {
    const element = document.getElementById("step" + i);

    if (!element) continue;

    element.classList.remove("active", "completed");

    if (i < step + 1) {
      element.classList.add("completed");
    } else if (i === step + 1) {
      element.classList.add("active");
    }
  }

  if (generationStatus) {
    generationStatus.textContent =
      generationMessages[Math.min(step, 4)];
  }
}

function completeGenerationSteps() {
  for (let i = 1; i <= 5; i++) {
    const element = document.getElementById("step" + i);

    if (element) {
      element.classList.remove("active");
      element.classList.add("completed");
    }
  }

  if (generationStatus) {
    generationStatus.textContent = "Your recipe is ready!";
  }
}

function resetGenerationProgress() {
  clearInterval(generationTimer);
  currentStep = 0;

  for (let i = 1; i <= 5; i++) {
    const element = document.getElementById("step" + i);

    if (element) {
      element.classList.remove("active", "completed");
    }
  }

  if (generationStatus) {
    generationStatus.textContent =
      "Please wait while we prepare your recipe.";
  }
}

/* --------------------------------
   AUDIO UPLOAD
-------------------------------- */

function resetAudio() {
  if (audioFile) {
    audioFile.value = "";
  }

  recordedAudioBlob = null;

  if (audioUrl) {
    URL.revokeObjectURL(audioUrl);
    audioUrl = null;
  }

  if (audioPreview) {
    audioPreview.removeAttribute("src");
    audioPreview.style.display = "none";
  }

  if (fileName) {
    fileName.textContent = "No file selected";
  }

  if (uploadStatus) {
    uploadStatus.textContent = "";
  }

  if (generateBtn) {
    generateBtn.disabled = true;
  }
}

if (chooseFile && audioFile) {
  chooseFile.addEventListener("click", () => {
    audioFile.click();
  });
}

if (audioFile) {
  audioFile.addEventListener("change", () => {
    const file = audioFile.files?.[0];

    if (!file) return;

    const extension = file.name.split(".").pop().toLowerCase();

    const allowedExtensions = [
      "mp3",
      "wav",
      "m4a",
      "aac",
      "ogg",
      "oga",
      "flac",
      "webm"
    ];

    const isMp4Video =
      extension === "mp4" ||
      file.type === "video/mp4";

    const isAudio =
      file.type.startsWith("audio/") ||
      allowedExtensions.includes(extension);

    if (
      isMp4Video ||
      !isAudio ||
      !allowedExtensions.includes(extension)
    ) {
      audioFile.value = "";

      if (fileName) {
        fileName.textContent = "No file selected";
      }

      if (generateBtn) {
        generateBtn.disabled = true;
      }

      if (uploadStatus) {
        uploadStatus.textContent =
          "Please choose an audio file only. MP4 video files are not supported.";
      }

      return;
    }

    if (file.size > 20 * 1024 * 1024) {
      audioFile.value = "";

      if (uploadStatus) {
        uploadStatus.textContent =
          "Audio file must be smaller than 20 MB.";
      }

      if (generateBtn) {
        generateBtn.disabled = true;
      }

      return;
    }

    recordedAudioBlob = null;

    if (fileName) {
      fileName.textContent = file.name;
    }

    if (uploadStatus) {
      uploadStatus.textContent =
        "Audio selected. Preview it below before submitting.";
    }

    if (audioUrl) {
      URL.revokeObjectURL(audioUrl);
    }

    audioUrl = URL.createObjectURL(file);

    if (audioPreview) {
      audioPreview.src = audioUrl;
      audioPreview.style.display = "block";
    }

    if (generateBtn) {
      generateBtn.disabled = false;
    }
  });
}

/* --------------------------------
   AUDIO RECORDING
-------------------------------- */

if (recordBtn) {
  recordBtn.addEventListener("click", async () => {
    if (
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia ||
      !window.MediaRecorder
    ) {
      if (uploadStatus) {
        uploadStatus.textContent =
          "Audio recording is not supported in this browser. Use a recent browser over HTTPS or localhost.";
      }

      return;
    }

    try {
      currentStream = await navigator.mediaDevices.getUserMedia({
        audio: true
      });

      audioChunks = [];

      const preferredType = [
        "audio/webm;codecs=opus",
        "audio/webm",
        "audio/ogg;codecs=opus"
      ].find(type => MediaRecorder.isTypeSupported(type));

      mediaRecorder = preferredType
        ? new MediaRecorder(currentStream, { mimeType: preferredType })
        : new MediaRecorder(currentStream);

      mediaRecorder.addEventListener("dataavailable", event => {
        if (event.data && event.data.size > 0) {
          audioChunks.push(event.data);
        }
      });

      mediaRecorder.addEventListener("stop", () => {
        recordedAudioBlob = new Blob(audioChunks, {
          type: mediaRecorder.mimeType || "audio/webm"
        });

        if (audioUrl) {
          URL.revokeObjectURL(audioUrl);
        }

        audioUrl = URL.createObjectURL(recordedAudioBlob);

        if (audioPreview) {
          audioPreview.src = audioUrl;
          audioPreview.style.display = "block";
        }

        if (generateBtn) {
          generateBtn.disabled = false;
        }

        if (fileName) {
          fileName.textContent = "Recorded recipe audio";
        }

        if (uploadStatus) {
          uploadStatus.textContent =
            "Recording saved. Preview your audio below.";
        }

        if (currentStream) {
          currentStream.getTracks().forEach(track => track.stop());
          currentStream = null;
        }

        recordBtn.disabled = false;

        if (stopBtn) {
          stopBtn.disabled = true;
        }
      });

      mediaRecorder.start();

      recordBtn.disabled = true;

      if (stopBtn) {
        stopBtn.disabled = false;
      }

      if (generateBtn) {
        generateBtn.disabled = true;
      }

      if (uploadStatus) {
        uploadStatus.textContent =
          "Recording... Speak clearly about the ingredients and cooking steps.";
      }

    } catch (error) {
      console.error("Recording error:", error);

      if (uploadStatus) {
        uploadStatus.textContent =
          "Microphone permission was denied or the microphone is unavailable.";
      }

      recordBtn.disabled = false;

      if (stopBtn) {
        stopBtn.disabled = true;
      }
    }
  });
}

if (stopBtn) {
  stopBtn.addEventListener("click", () => {
    if (mediaRecorder && mediaRecorder.state !== "inactive") {
      mediaRecorder.stop();
    }
  });
}

if (homeRecordBtn) {
  homeRecordBtn.addEventListener("click", () => {
    showPage("upload");

    if (recordBtn) {
      recordBtn.click();
    }
  });
}

/* --------------------------------
   COMMON HELPERS
-------------------------------- */

function createElement(tag, className, text) {
  const element = document.createElement(tag);

  if (className) {
    element.className = className;
  }

  if (text !== undefined && text !== null) {
    element.textContent = text;
  }

  return element;
}

function getValue(value, fallback = "Not available") {
  if (
    value === undefined ||
    value === null ||
    value === ""
  ) {
    return fallback;
  }

  return value;
}

function getArray(value) {
  return Array.isArray(value) ? value : [];
}

function getStepText(step) {
  if (typeof step === "string") {
    return step;
  }

  return step?.instruction || step?.description || "";
}

function getIngredientName(ingredient) {
  if (typeof ingredient === "string") {
    return ingredient;
  }

  return ingredient?.name || "Ingredient";
}

function getIngredientQuantity(ingredient) {
  if (typeof ingredient === "string") {
    return "";
  }

  return ingredient?.quantity || "";
}

/* --------------------------------
   RECIPE LAYOUT
-------------------------------- */

function createTimeItem(label, id) {
  const item = createElement("div", "time-item");

  const title = createElement("span", "", label);
  const value = createElement("strong", "", "Not available");

  value.id = id;

  item.append(title, value);

  return item;
}

function createRecipeLayout() {
  const result = document.getElementById("result");

  if (!result) return null;

  const container = result.querySelector(".result-container");

  if (!container) return null;

  container.replaceChildren();

  const layout = createElement("div", "result-layout");

  const left = createElement("div", "result-left");
  const right = createElement("div", "result-right");

  const imageWrap = createElement("div", "recipe-image-wrap");

  const recipeImage = createElement("img", "recipe-image");
  recipeImage.id = "recipeImage";
  recipeImage.alt = "Recipe food photograph";

  const imagePlaceholder = createElement(
    "div",
    "recipe-image-placeholder",
    "🍲"
  );

  imageWrap.append(recipeImage, imagePlaceholder);

  const imageCaption = createElement("div", "recipe-image-caption");

  const imageHeading = createElement(
    "strong",
    "",
    "Dadi ki Rasoi"
  );

  const imageCredit = createElement(
    "a",
    "recipe-image-credit",
    "Dadi ki Rasoi"
  );

  imageCredit.target = "_blank";
  imageCredit.rel = "noopener noreferrer";

  imageCaption.append(imageHeading, imageCredit);

  const rating = createElement("div", "recipe-rating");

  const ratingLabel = createElement(
    "span",
    "rating-label",
    "⭐ Rating"
  );

  const ratingStars = createElement("div", "rating-stars");

  for (let i = 1; i <= 5; i++) {
    const star = createElement("button", "rating-star", "★");

    star.type = "button";
    star.dataset.rating = i;
    star.setAttribute("aria-label", i + " star rating");

    star.addEventListener("click", () => {
      userRating = i;
      updateRatingStars();
    });

    ratingStars.appendChild(star);
  }

  rating.append(ratingLabel, ratingStars);

  const servings = createElement("div", "recipe-servings");
  servings.id = "resultServings";

  const servingsLabel = createElement("span", "", "🍽️ Servings");

  const servingsControl = createElement("div", "servings-control");

  const decreaseButton = createElement("button", "", "−");
  decreaseButton.type = "button";
  decreaseButton.setAttribute("aria-label", "Decrease servings");

  const servingsValue = createElement("strong", "", "1");
  servingsValue.id = "servingsValue";

  const increaseButton = createElement("button", "", "+");
  increaseButton.type = "button";
  increaseButton.setAttribute("aria-label", "Increase servings");

  decreaseButton.addEventListener("click", () => {
    if (selectedServings > 1) {
      selectedServings--;
      updateServings();
    }
  });

  increaseButton.addEventListener("click", () => {
    if (selectedServings < 50) {
      selectedServings++;
      updateServings();
    }
  });

  servingsControl.append(
    decreaseButton,
    servingsValue,
    increaseButton
  );

  servings.append(servingsLabel, servingsControl);

  const actionButtons = createElement("div", "result-action-buttons");

  const pdfButton = createElement("button", "result-action-btn");
  pdfButton.type = "button";
  pdfButton.innerHTML = "<span>🖨️</span><span>Print</span>";
  pdfButton.addEventListener("click", saveRecipePDF);

  const shareButton = createElement("button", "result-action-btn");
  shareButton.type = "button";
  shareButton.innerHTML = "<span>↗</span><span>Share Recipe</span>";
  shareButton.addEventListener("click", shareRecipe);

  actionButtons.append(pdfButton, shareButton);

  left.append(
    imageWrap,
    imageCaption,
    rating,
    servings,
    actionButtons
  );

  const overview = createElement("div", "recipe-overview");

  const name = createElement("h1", "", "Recipe Name");
  name.id = "recipeName";

  const description = createElement("p", "", "");
  description.id = "recipeDescription";

  overview.append(name, description);

  const times = createElement("div", "recipe-time-details");

  const duration = createTimeItem("Duration", "durationValue");
  const process = createTimeItem("Cooking time", "processTimeValue");
  const preparation = createTimeItem(
    "Preparation time",
    "prepTimeValue"
  );

  times.append(duration, process, preparation);

  const information = createElement("section", "recipe-information");

  information.append(
    createElement("h2", "", "Recipe Information")
  );

  const tabs = createElement("div", "recipe-tabs");
  tabs.setAttribute("role", "tablist");
  tabs.setAttribute("aria-label", "Recipe information");

  const tabDetails = [
    { id: "ingredients", icon: "☷", label: "Ingredients" },
    { id: "steps", icon: "♨", label: "Step-by-Step" },
    { id: "tips", icon: "♧", label: "Tips" },
    { id: "health", icon: "♡", label: "Health" }
  ];

  tabDetails.forEach((tab, index) => {
    const button = createElement("button", "recipe-tab");

    button.type = "button";
    button.dataset.tab = tab.id;
    button.setAttribute("role", "tab");
    button.setAttribute("aria-selected", index === 0 ? "true" : "false");

    if (index === 0) {
      button.classList.add("active");
    }

    button.append(
      createElement("span", "tab-icon", tab.icon),
      createElement("span", "", tab.label)
    );

    button.addEventListener("click", () => {
      openRecipeTab(tab.id);
    });

    tabs.appendChild(button);
  });

  const content = createElement("div", "recipe-tab-content");

  const ingredientPanel = createElement("div", "tab-panel");
  ingredientPanel.id = "ingredientsPanel";
  ingredientPanel.setAttribute("role", "tabpanel");

  ingredientPanel.append(
    createElement("h3", "", "Ingredients checklist")
  );

  const ingredientList = createElement("ul", "ingredient-list");
  ingredientList.id = "ingredientList";

  ingredientPanel.appendChild(ingredientList);

  const stepsPanel = createElement("div", "tab-panel");
  stepsPanel.id = "stepsPanel";
  stepsPanel.hidden = true;
  stepsPanel.setAttribute("role", "tabpanel");

  stepsPanel.append(
    createElement("h3", "", "Step-by-step cooking process")
  );

  const instructionList = createElement("div", "instruction-list");
  instructionList.id = "instructionList";

  stepsPanel.appendChild(instructionList);

  const tipsPanel = createElement("div", "tab-panel");
  tipsPanel.id = "tipsPanel";
  tipsPanel.hidden = true;
  tipsPanel.setAttribute("role", "tabpanel");

  tipsPanel.append(
    createElement("h3", "", "Cooking and Health Tips")
  );

  const cookingTips = createElement("div", "tips-content");
  cookingTips.id = "cookingTips";

  const healthTips = createElement("div", "tips-content");
  healthTips.id = "healthTips";

  tipsPanel.append(cookingTips, healthTips);

  const healthPanel = createElement("div", "tab-panel");
  healthPanel.id = "healthPanel";
  healthPanel.hidden = true;
  healthPanel.setAttribute("role", "tabpanel");

  healthPanel.append(
    createElement("h3", "", "Health Information")
  );

  const healthGrid = createElement("div", "health-grid");
  healthGrid.id = "healthGrid";

  const nutritionCard = createElement("div", "nutrition-card");

  nutritionCard.append(
    createElement("h4", "", "Calories and Nutrition")
  );

  const nutritionList = createElement("div", "nutrition-list");
  nutritionList.id = "nutritionList";

  nutritionCard.appendChild(nutritionList);
  healthPanel.append(healthGrid, nutritionCard);

  content.append(
    ingredientPanel,
    stepsPanel,
    tipsPanel,
    healthPanel
  );

  information.append(tabs, content);

  right.append(overview, times, information);

  layout.append(left, right);

  container.appendChild(layout);

  const bottomActions = createElement("div", "result-actions");

  const newRecipeButton = createElement(
    "button",
    "secondary-btn",
    "↻ Create Another Recipe"
  );

  newRecipeButton.type = "button";

  newRecipeButton.addEventListener("click", () => {
    resetAudio();
    resetGenerationProgress();
    showPage("upload");
  });

  bottomActions.appendChild(newRecipeButton);
  container.appendChild(bottomActions);

  return {
    recipeImage,
    imagePlaceholder,
    imageCredit,
    name,
    description,
    duration,
    process,
    preparation,
    servingsValue,
    ingredientList,
    instructionList,
    healthGrid,
    nutritionList,
    cookingTips,
    healthTips
  };
}

/* --------------------------------
   RECIPE TABS
-------------------------------- */

function openRecipeTab(tabName) {
  const tabs = document.querySelectorAll(".recipe-tab");

  tabs.forEach(tab => {
    const isActive = tab.dataset.tab === tabName;

    tab.classList.toggle("active", isActive);
    tab.setAttribute("aria-selected", String(isActive));
  });

  const panels = {
    ingredients: "ingredientsPanel",
    steps: "stepsPanel",
    tips: "tipsPanel",
    health: "healthPanel"
  };

  Object.entries(panels).forEach(([name, id]) => {
    const panel = document.getElementById(id);

    if (panel) {
      panel.hidden = name !== tabName;
    }
  });

  const content = document.querySelector(".recipe-tab-content");

  if (content) {
    content.scrollTop = 0;
  }
}

/* --------------------------------
   RATING
-------------------------------- */

function updateRatingStars() {
  document.querySelectorAll(".rating-star").forEach(star => {
    const rating = Number(star.dataset.rating);

    star.classList.toggle(
      "selected",
      rating <= userRating
    );
  });
}

/* --------------------------------
   INGREDIENTS
-------------------------------- */

function addIngredient(ingredient, list) {
  const item = createElement("li");

  const checkbox = createElement("input", "ingredient-checkbox");
  checkbox.type = "checkbox";

  const name = createElement(
    "span",
    "ingredient-name",
    getIngredientName(ingredient)
  );

  const quantity = getIngredientQuantity(ingredient);

  if (quantity) {
    name.textContent += " – " + quantity;
  }

  checkbox.addEventListener("change", () => {
    item.classList.toggle("checked", checkbox.checked);
  });

  item.append(checkbox, name);
  list.appendChild(item);
}

/* --------------------------------
   STEP INSTRUCTIONS
-------------------------------- */

function addInstruction(step, index, list) {
  const item = createElement("div", "instruction-item");

  const text = createElement("div", "instruction-text");

  const heading = createElement(
    "h4",
    "",
    "Step " + (index + 1)
  );

  const description = createElement(
    "p",
    "",
    getStepText(step)
  );

  text.append(heading, description);
  item.appendChild(text);

  list.appendChild(item);
}

/* --------------------------------
   HEALTH INFORMATION
-------------------------------- */

function addHealthCard(title, items, container) {
  const card = createElement("div", "health-card");

  card.append(createElement("h4", "", title));

  const list = createElement("ul");

  const values = getArray(items);

  values.forEach(value => {
    const text =
      typeof value === "string"
        ? value
        : value?.name || value?.description || "";

    if (text) {
      list.appendChild(createElement("li", "", text));
    }
  });

  if (!list.children.length) {
    list.appendChild(
      createElement("li", "", "Information not available")
    );
  }

  card.appendChild(list);
  container.appendChild(card);
}

function addNutrition(data, container) {
  const values = [
    ["Calories", data.calories],
    ["Protein", data.protein],
    ["Carbohydrates", data.carbohydrates],
    ["Fat", data.fat],
    ["Fiber", data.fiber]
  ];

  values.forEach(([label, value]) => {
    if (
      value === undefined ||
      value === null ||
      value === ""
    ) {
      return;
    }

    const item = createElement("div", "nutrition-item");

    const valueLabel = createElement("strong", "", String(value));

    item.append(
      createElement("span", "", label),
      valueLabel
    );

    container.appendChild(item);
  });

  if (!container.children.length) {
    container.appendChild(
      createElement(
        "p",
        "",
        "Nutrition information not available."
      )
    );
  }
}

/* --------------------------------
   COOKING TIPS
-------------------------------- */

function addTips(title, tips, container) {
  container.replaceChildren();

  container.append(
    createElement("h4", "", title)
  );

  const list = createElement("ul");

  getArray(tips).forEach(tip => {
    const text =
      typeof tip === "string"
        ? tip
        : tip?.tip || tip?.description || "";

    if (text) {
      list.appendChild(
        createElement("li", "", text)
      );
    }
  });

  if (!list.children.length) {
    list.appendChild(
      createElement("li", "", "No information available.")
    );
  }

  container.appendChild(list);
}

/* --------------------------------
   SERVINGS ADJUSTMENT
-------------------------------- */

function updateServings() {
  const servingsValue = document.getElementById("servingsValue");

  if (servingsValue) {
    servingsValue.textContent = selectedServings;
  }

  const ingredientList = document.getElementById("ingredientList");

  if (!ingredientList) return;

  ingredientList.replaceChildren();

  originalIngredients.forEach(ingredient => {
    const updatedIngredient = { ...ingredient };

    if (
      typeof ingredient === "object" &&
      ingredient !== null &&
      ingredient.quantity
    ) {
      updatedIngredient.quantity = scaleQuantity(
        ingredient.quantity,
        selectedServings,
        originalServings
      );
    }

    addIngredient(updatedIngredient, ingredientList);
  });
}

function scaleQuantity(quantity, newServings, oldServings) {
  if (!oldServings || oldServings <= 0) {
    return quantity;
  }

  const text = String(quantity);

  const match = text.match(
    /^(\d+(?:\.\d+)?|\d+\s*\/\s*\d+)(.*)$/
  );

  if (!match) {
    return quantity;
  }

  let amount = match[1].replace(/\s/g, "");

  if (amount.includes("/")) {
    const parts = amount.split("/");
    amount = Number(parts[0]) / Number(parts[1]);
  } else {
    amount = Number(amount);
  }

  if (!Number.isFinite(amount)) {
    return quantity;
  }

  const scaled = amount * newServings / oldServings;

  const rounded = Math.round(scaled * 100) / 100;

  return rounded + match[2];
}

/* --------------------------------
   DISPLAY RECIPE
-------------------------------- */

function displayRecipe(data) {
  currentRecipe = data.recipe || data || {};
  userRating = 0;

  const recipe = currentRecipe;
  const elements = createRecipeLayout();

  if (!elements) return;

  elements.name.textContent =
    getValue(recipe.recipe_name, "Your Recipe");

  elements.description.textContent =
    getValue(recipe.description, "");

  elements.duration.querySelector("strong").textContent =
    getValue(recipe.duration || recipe.total_time);

  elements.process.querySelector("strong").textContent =
    getValue(recipe.cooking_time || recipe.process_time);

  elements.preparation.querySelector("strong").textContent =
    getValue(recipe.preparation_time);

  originalServings = Number(recipe.servings) || 1;
  selectedServings = originalServings;

  elements.servingsValue.textContent = selectedServings;

  originalIngredients = getArray(recipe.ingredients);

  /* FIXED DADI KI RASOI IMAGE */

  elements.recipeImage.onload = () => {
    elements.recipeImage.style.display = "block";
    elements.imagePlaceholder.style.display = "none";
  };

  elements.recipeImage.onerror = () => {
    elements.recipeImage.style.display = "none";
    elements.imagePlaceholder.style.display = "flex";
  };

  elements.recipeImage.alt = "Dadi ki Rasoi";
  elements.recipeImage.src = "/dadi-ki-rasoi.webp";
  elements.imageCredit.textContent = "Dadi ki Rasoi";
  elements.imageCredit.removeAttribute("href");
  elements.imageCredit.style.pointerEvents = "none";
  elements.imageCredit.style.textDecoration = "none";

  elements.ingredientList.replaceChildren();

  originalIngredients.forEach(ingredient => {
    addIngredient(ingredient, elements.ingredientList);
  });

  elements.instructionList.replaceChildren();

  getArray(recipe.steps).forEach((step, index) => {
    addInstruction(
      step,
      index,
      elements.instructionList
    );
  });

  elements.healthGrid.replaceChildren();

  const health = recipe.health || {};

  addHealthCard(
    "Advantages",
    health.advantages || recipe.advantages,
    elements.healthGrid
  );

  addHealthCard(
    "Disadvantages",
    health.disadvantages || recipe.disadvantages,
    elements.healthGrid
  );

  elements.nutritionList.replaceChildren();

  addNutrition(
    health.nutrition || recipe.nutrition || {},
    elements.nutritionList
  );

  addTips(
    "Cooking Tips",
    recipe.tips || [],
    elements.cookingTips
  );

  addTips(
    "Health Tips",
    health.tips || recipe.health_tips || [],
    elements.healthTips
  );

  openRecipeTab("ingredients");
}

/* --------------------------------
   BUILD COMPLETE RECIPE TEXT
-------------------------------- */

function getRecipeText() {
  if (!currentRecipe) return "";

  const recipe = currentRecipe;
  const health = recipe.health || {};

  const ingredients = getArray(recipe.ingredients)
    .map(ingredient => {
      const name = getIngredientName(ingredient);
      const quantity = getIngredientQuantity(ingredient);
      const line = quantity
        ? `${name} – ${quantity}`
        : name;

      return line;
    })
    .join("\n");

  const steps = getArray(recipe.steps)
    .map((step, index) => {
      return `${index + 1}. ${getStepText(step)}`;
    })
    .join("\n");

  const tips = [
    ...getArray(recipe.tips),
    ...getArray(health.tips || recipe.health_tips)
  ].map(tip => {
    return typeof tip === "string"
      ? tip
      : tip?.tip || tip?.description || "";
  }).filter(Boolean).join("\n");

  const advantages = getArray(
    health.advantages || recipe.advantages
  ).map(item => {
    return typeof item === "string" ? item : item?.name || "";
  }).filter(Boolean).join("\n");

  const disadvantages = getArray(
    health.disadvantages || recipe.disadvantages
  ).map(item => {
    return typeof item === "string" ? item : item?.name || "";
  }).filter(Boolean).join("\n");

  const nutrition = health.nutrition || recipe.nutrition || {};

  return [
    recipe.recipe_name || "My Recipe",
    recipe.description || "",
    "",
    `Preparation time: ${recipe.preparation_time || "Not available"}`,
    `Cooking time: ${recipe.cooking_time || recipe.process_time || "Not available"}`,
    `Duration: ${recipe.duration || recipe.total_time || "Not available"}`,
    `Servings: ${selectedServings || recipe.servings || "Not available"}`,
    "",
    "INGREDIENTS",
    ingredients || "Not available",
    "",
    "STEP-BY-STEP",
    steps || "Not available",
    "",
    "COOKING TIPS",
    tips || "Not available",
    "",
    "HEALTH INFORMATION",
    "Advantages:",
    advantages || "Not available",
    "",
    "Disadvantages:",
    disadvantages || "Not available",
    "",
    "Nutrition:",
    Object.entries(nutrition)
      .map(([key, value]) => `${key}: ${value}`)
      .join("\n") || "Not available",
    "",
    "",
    "Shared using Andaaz Se"
  ].join("\n");
}

/* --------------------------------
   LOAD PDF LIBRARY
-------------------------------- */

function loadPdfLibrary() {
  if (window.html2pdf) {
    return Promise.resolve();
  }

  if (pdfLibraryPromise) {
    return pdfLibraryPromise;
  }

  pdfLibraryPromise = new Promise((resolve, reject) => {
    const script = document.createElement("script");

    script.src =
      "https://cdnjs.cloudflare.com/ajax/libs/html2pdf.js/0.10.1/html2pdf.bundle.min.js";

    script.onload = () => {
      if (window.html2pdf) {
        resolve();
      } else {
        reject(new Error("PDF library could not be loaded."));
      }
    };

    script.onerror = () => {
      reject(new Error("Unable to load the PDF library. Check your internet connection."));
    };

    document.head.appendChild(script);
  });

  return pdfLibraryPromise;
}

/* --------------------------------
   CREATE PDF CONTENT
-------------------------------- */

function createPdfContent() {
  const recipe = currentRecipe;
  const health = recipe.health || {};

  const wrapper = createElement("div");

  wrapper.style.width = "760px";
  wrapper.style.padding = "35px";
  wrapper.style.background = "#fffaf2";
  wrapper.style.color = "#382b25";
  wrapper.style.fontFamily = "Arial, sans-serif";
  wrapper.style.lineHeight = "1.6";

  const heading = createElement(
    "h1",
    "",
    recipe.recipe_name || "Traditional Recipe"
  );

  heading.style.color = "#742d32";
  heading.style.fontSize = "30px";
  heading.style.margin = "0 0 12px";

  wrapper.appendChild(heading);

  const brand = createElement(
    "p",
    "",
    "ANDAAZ SE  |  Preserve Traditions, One Recipe at a Time."
  );

  brand.style.color = "#98713f";
  brand.style.fontSize = "12px";
  brand.style.fontWeight = "bold";

  wrapper.appendChild(brand);

  const description = createElement(
    "p",
    "",
    recipe.description || ""
  );

  description.style.color = "#66564c";
  wrapper.appendChild(description);

  function addPdfSection(title, content) {
    const section = createElement("section");

    section.style.marginTop = "22px";
    section.style.padding = "15px";
    section.style.background = "#fff";
    section.style.border = "1px solid #eadfce";
    section.style.borderRadius = "10px";

    const sectionHeading = createElement("h2", "", title);

    sectionHeading.style.color = "#742d32";
    sectionHeading.style.fontSize = "19px";
    sectionHeading.style.margin = "0 0 10px";

    section.appendChild(sectionHeading);

    if (typeof content === "string") {
      const paragraph = createElement("p", "", content);
      paragraph.style.margin = "0";
      section.appendChild(paragraph);
    } else {
      section.appendChild(content);
    }

    wrapper.appendChild(section);
  }

  const meta = createElement("div");

  meta.style.display = "grid";
  meta.style.gridTemplateColumns = "repeat(2, 1fr)";
  meta.style.gap = "10px";

  [
    ["Preparation time", `${getValue(recipe.preparation_time)}`],
    ["Cooking time", `${getValue(recipe.cooking_time || recipe.process_time)}`],
    ["Total duration", `${getValue(recipe.duration || recipe.total_time)}`],
    ["Servings", selectedServings || recipe.servings]
  ].forEach(([label, value]) => {
    const item = createElement("div");

    item.style.padding = "10px";
    item.style.background = "#f6efe5";
    item.style.borderRadius = "7px";

    const strong = createElement("strong", "", label);
    const paragraph = createElement(
      "p",
      "",
      getValue(value)
    );

    paragraph.style.margin = "3px 0 0";

    item.append(strong, paragraph);
    meta.appendChild(item);
  });

  addPdfSection("Recipe Details", meta);

  const ingredientContent = createElement("ul");

  getArray(recipe.ingredients).forEach(ingredient => {
    const quantity = getIngredientQuantity(ingredient);

    const text = (
      quantity
        ? `${getIngredientName(ingredient)} – ${quantity}`
        : getIngredientName(ingredient)
    );

    ingredientContent.appendChild(
      createElement("li", "", text)
    );
  });

  addPdfSection("Ingredients", ingredientContent);

  const stepsContent = createElement("ol");

  getArray(recipe.steps).forEach(step => {
    stepsContent.appendChild(
      createElement("li", "", getStepText(step))
    );
  });

  addPdfSection("Step-by-Step Instructions", stepsContent);

  const tipsContent = createElement("ul");

  const allTips = [
    ...getArray(recipe.tips),
    ...getArray(health.tips || recipe.health_tips)
  ];

  allTips.forEach(tip => {
    const value =
      typeof tip === "string"
        ? tip
        : tip?.tip || tip?.description || "";

    if (value) {
      tipsContent.appendChild(
        createElement("li", "", value)
      );
    }
  });

  addPdfSection("Cooking and Health Tips", tipsContent);

  const healthContent = createElement("div");

  const advantages = getArray(
    health.advantages || recipe.advantages
  );

  const disadvantages = getArray(
    health.disadvantages || recipe.disadvantages
  );

  const advantageHeading = createElement("h3", "", "Advantages");
  healthContent.appendChild(advantageHeading);

  const advantageList = createElement("ul");

  advantages.forEach(item => {
    advantageList.appendChild(
      createElement(
        "li",
        "",
        typeof item === "string" ? item : item?.name || ""
      )
    );
  });

  if (!advantages.length) {
    advantageList.appendChild(
      createElement("li", "", "Information not available")
    );
  }

  healthContent.appendChild(advantageList);

  const disadvantageHeading = createElement(
    "h3",
    "",
    "Disadvantages"
  );

  healthContent.appendChild(disadvantageHeading);

  const disadvantageList = createElement("ul");

  disadvantages.forEach(item => {
    disadvantageList.appendChild(
      createElement(
        "li",
        "",
        typeof item === "string" ? item : item?.name || ""
      )
    );
  });

  if (!disadvantages.length) {
    disadvantageList.appendChild(
      createElement("li", "", "Information not available")
    );
  }

  healthContent.appendChild(disadvantageList);

  const nutritionHeading = createElement(
    "h3",
    "",
    "Nutrition Information"
  );

  healthContent.appendChild(nutritionHeading);

  const nutrition = health.nutrition || recipe.nutrition || {};
  const nutritionList = createElement("ul");

  Object.entries(nutrition).forEach(([key, value]) => {
    if (key === "nutrition_estimated") return;

    nutritionList.appendChild(
      createElement(
        "li",
        "",
        `${key}: ${value}`
      )
    );
  });

  if (!nutritionList.children.length) {
    nutritionList.appendChild(
      createElement("li", "", "Nutrition information not available")
    );
  }

  healthContent.appendChild(nutritionList);

  addPdfSection("Health Information", healthContent);

  const footer = createElement(
    "p",
    "",
    "Prepared with Andaaz Se"
  );

  footer.style.marginTop = "25px";
  footer.style.textAlign = "center";
  footer.style.color = "#98713f";
  footer.style.fontWeight = "bold";

  wrapper.appendChild(footer);

  return wrapper;
}

/* --------------------------------
   GENERATE PDF BLOB
-------------------------------- */

async function generateRecipePdfBlob() {
  if (!currentRecipe) {
    throw new Error("No recipe is available.");
  }

  await loadPdfLibrary();

  const pdfContent = createPdfContent();

  pdfContent.style.position = "fixed";
  pdfContent.style.left = "0";
  pdfContent.style.top = "0";
  pdfContent.style.zIndex = "2147483647";
  pdfContent.style.display = "block";
  pdfContent.style.visibility = "visible";
  pdfContent.style.opacity = "1";
  pdfContent.style.pointerEvents = "none";
  pdfContent.style.boxSizing = "border-box";
  pdfContent.style.width = "760px";
  pdfContent.style.maxWidth = "760px";
  pdfContent.style.minHeight = "100px";
  pdfContent.style.overflow = "visible";

  document.body.appendChild(pdfContent);

  try {
    if (document.fonts?.ready) {
      await document.fonts.ready;
    }

    const pdfImages = Array.from(pdfContent.querySelectorAll("img"));

    await Promise.all(pdfImages.map(image => {
      if (image.complete && image.naturalWidth > 0) {
        return Promise.resolve();
      }

      return new Promise(resolve => {
        image.onload = resolve;
        image.onerror = resolve;
      });
    }));

    const options = {
      margin: 8,
      filename: "Andaaz-Se-Recipe.pdf",
      image: {
        type: "jpeg",
        quality: 0.95
      },
      html2canvas: {
        scale: 1.5,
        useCORS: true,
        allowTaint: false,
        backgroundColor: "#fffaf2",
        scrollX: 0,
        scrollY: 0,
        width: 760,
        windowWidth: 800,
        logging: false
      },
      jsPDF: {
        unit: "mm",
        format: "a4",
        orientation: "portrait"
      },
      pagebreak: {
        mode: ["avoid-all", "css", "legacy"]
      }
    };

    const pdfBlob = await window.html2pdf()
      .set(options)
      .from(pdfContent)
      .toPdf()
      .get("pdf")
      .then(pdf => pdf.output("blob"));

    if (
      !(pdfBlob instanceof Blob) ||
      pdfBlob.type !== "application/pdf" ||
      pdfBlob.size < 1000
    ) {
      throw new Error(
        "The PDF was empty. Please try generating it again."
      );
    }

    return pdfBlob;

  } finally {
    pdfContent.remove();
  }
}

/* --------------------------------
   SAVE RECIPE AS PDF
-------------------------------- */

function saveRecipePDF() {
  if (!currentRecipe) {
    alert("Please generate a recipe first.");
    return;
  }

  const printWindow = window.open("", "_blank");

  if (!printWindow) {
    alert("Please allow pop-ups for this website, then click Print again.");
    return;
  }

  const esc = value => String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");

  const recipe = currentRecipe;
  const health = recipe.health || {};
  const ingredients = getArray(recipe.ingredients);
  const steps = getArray(recipe.steps);
  const tips = getArray(recipe.tips);
  const nutrition = health.nutrition || recipe.nutrition || {};

  const ingredientHtml = ingredients.map(item => {
    const name = getIngredientName(item);
    const quantity = getIngredientQuantity(item);

    return `<li>${esc(quantity ? `${name} – ${quantity}` : name)}</li>`;
  }).join("") || "<li>Not available</li>";

  const stepHtml = steps.map(item =>
    `<li>${esc(getStepText(item))}</li>`
  ).join("") || "<li>Not available</li>";

  const tipHtml = tips.map(item =>
    `<li>${esc(typeof item === "string" ? item : item.tip || item.description || "")}</li>`
  ).join("") || "<li>Not available</li>";

  const simpleList = value => getArray(value).map(item =>
    `<li>${esc(typeof item === "string" ? item : item.name || item.description || "")}</li>`
  ).join("") || "<li>Not available</li>";

  const nutritionHtml = Object.entries(nutrition)
    .filter(([key]) => key !== "nutrition_estimated")
    .map(([key, value]) =>
      `<li><strong>${esc(key)}:</strong> ${esc(value)}</li>`
    ).join("") || "<li>Not available</li>";

  const title = esc(recipe.recipe_name || "Traditional Recipe");

  printWindow.document.open();

  printWindow.document.write(`<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<title>${title} | Andaaz Se</title>

<style>
* {
  box-sizing: border-box;
}

body {
  font-family: Arial, sans-serif;
  color: #26364a;
  line-height: 1.55;
  padding: 24px;
}

h1, h2 {
  color: #315b91;
}

h2 {
  border-bottom: 1px solid #dbe5ef;
  padding-bottom: 6px;
}

.brand {
  color: #98713f;
  font-weight: bold;
}

.meta {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin: 16px 0;
}

.meta div {
  flex: 1;
  min-width: 130px;
  background: #f1f6fc;
  padding: 10px;
  border-radius: 8px;
}

.meta strong {
  display: block;
  color: #315b91;
}

section {
  margin: 18px 0;
  break-inside: avoid;
}

li {
  margin: 5px 0;
}

@page {
  size: A4;
  margin: 14mm;
}

@media print {
  body {
    padding: 0;
  }
}
</style>
</head>

<body>

<h1>${title}</h1>

<p class="brand">ANDAAZ SE · Traditional Recipes</p>

<p>${esc(recipe.description || "")}</p>

<div class="meta">
  <div>
    <strong>Duration</strong>
    ${esc(recipe.duration || recipe.total_time || "Not available")}
  </div>

  <div>
    <strong>Cooking time</strong>
    ${esc(recipe.cooking_time || recipe.process_time || "Not available")}
  </div>

  <div>
    <strong>Preparation time</strong>
    ${esc(recipe.preparation_time || "Not available")}
  </div>

  <div>
    <strong>Servings</strong>
    ${esc(selectedServings || recipe.servings || "Not available")}
  </div>
</div>

<section>
  <h2>Ingredients</h2>
  <ul>${ingredientHtml}</ul>
</section>

<section>
  <h2>Step-by-Step Instructions</h2>
  <ol>${stepHtml}</ol>
</section>

<section>
  <h2>Cooking Tips</h2>
  <ul>${tipHtml}</ul>
</section>

<section>
  <h2>Health Information</h2>

  <h3>Advantages</h3>
  <ul>${simpleList(health.advantages)}</ul>

  <h3>Disadvantages</h3>
  <ul>${simpleList(health.disadvantages)}</ul>

  <h3>Nutrition</h3>
  <ul>${nutritionHtml}</ul>
</section>

<script>
window.onload = () => {
  setTimeout(() => {
    window.focus();
    window.print();
  }, 500);
};
<\/script>

</body>
</html>`);

  printWindow.document.close();
}

async function shareRecipe() {
  if (!currentRecipe) {
    alert("Please generate a recipe first.");
    return;
  }

  const button = document.querySelector(
    ".result-action-buttons button:last-child"
  );

  if (button) {
    button.disabled = true;
    button.textContent = "Preparing...";
  }

  try {
    const blob = await generateRecipePdfBlob();

    const fileName = (
      currentRecipe.recipe_name || "Andaaz-Se-Recipe"
    ).replace(/[\\/:*?"<>|]/g, "-") + ".pdf";

    const file = new File(
      [blob],
      fileName,
      { type: "application/pdf" }
    );

    if (
      navigator.canShare &&
      navigator.canShare({ files: [file] })
    ) {
      await navigator.share({
        title: currentRecipe.recipe_name || "Andaaz Se Recipe",
        text: "Traditional recipe shared using Andaaz Se.",
        files: [file]
      });

    } else {
      const url = URL.createObjectURL(blob);

      const link = document.createElement("a");

      link.href = url;
      link.download = fileName;

      document.body.appendChild(link);
      link.click();
      link.remove();

      setTimeout(() => {
        URL.revokeObjectURL(url);
      }, 2000);

      alert(
        "PDF downloaded. You can now attach it to WhatsApp, email or another sharing app."
      );
    }

  } catch (error) {
    if (error.name !== "AbortError") {
      console.error("Sharing error:", error);

      alert(
        error.message ||
        "Unable to share the recipe. Please try again."
      );
    }

  } finally {
    if (button) {
      button.disabled = false;
      button.innerHTML = "<span>↗</span><span>Share Recipe</span>";
    }
  }
}

/* --------------------------------
   GENERATE RECIPE
-------------------------------- */

async function generateRecipe() {
  if (!audioFile?.files?.[0] && !recordedAudioBlob) {
    if (uploadStatus) {
      uploadStatus.textContent =
        "Please upload or record your recipe audio first.";
    }

    return;
  }

  if (generateBtn) {
    generateBtn.disabled = true;
  }

  resetGenerationProgress();

  showPage("generation");
  updateGenerationStep(0);

  clearInterval(generationTimer);

  generationTimer = setInterval(() => {
    if (currentStep < 4) {
      updateGenerationStep(currentStep + 1);
    }
  }, 2500);

  try {
    const formData = new FormData();

    const audio = recordedAudioBlob || audioFile.files[0];

    const extension = recordedAudioBlob
      ? "webm"
      : audio.name.split(".").pop().toLowerCase();

    formData.append(
      "audio",
      audio,
      "recipe." + extension
    );

    const response = await fetch("/transcribe", {
      method: "POST",
      body: formData
    });

    let data;

    try {
      data = await response.json();
    } catch {
      throw new Error(
        "The server returned an invalid response. Please try again."
      );
    }

    if (!response.ok) {
      throw new Error(
        data.error || "Recipe generation failed."
      );
    }

    clearInterval(generationTimer);

    completeGenerationSteps();

    displayRecipe(data);

    setTimeout(() => {
      showPage("result");
    }, 800);

  } catch (error) {
    clearInterval(generationTimer);

    console.error("Recipe generation error:", error);

    showPage("upload");

    if (uploadStatus) {
      uploadStatus.textContent =
        error.message ||
        "Something went wrong. Please try again.";
    }

  } finally {
    if (generateBtn) {
      generateBtn.disabled = false;
    }
  }
}

if (generateBtn) {
  generateBtn.addEventListener("click", generateRecipe);
}

/* --------------------------------
   INITIAL PAGE
-------------------------------- */

const initialPage = location.hash.replace("#", "");

if (
  ["home", "upload", "how", "generation", "result"].includes(initialPage)
) {
  showPage(initialPage);
} else {
  showPage("home");
}
