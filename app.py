
import os
import re
import json
import uuid
import html
import logging
from io import BytesIO

from flask import Flask, request, jsonify, send_from_directory
from werkzeug.utils import secure_filename
from dotenv import load_dotenv
from google import genai
from google.genai import types

# -----------------------------------------
# CONFIGURATION
# -----------------------------------------

load_dotenv()

app = Flask(__name__, static_folder=".", static_url_path="")
app.config["MAX_CONTENT_LENGTH"] = 20 * 1024 * 1024

logging.basicConfig(level=logging.INFO)

GEMINI_API_KEY = os.getenv("GEMINI_API_KEY")
GEMINI_MODEL = "gemini-3.5-flash-lite"

if not GEMINI_API_KEY:
    raise ValueError("GEMINI_API_KEY not found in .env file")

client = genai.Client(api_key=GEMINI_API_KEY)

UPLOAD_FOLDER = os.path.join(app.root_path, "uploads")
IMAGE_FOLDER = os.path.join(app.root_path, "generated_images")

os.makedirs(UPLOAD_FOLDER, exist_ok=True)
os.makedirs(IMAGE_FOLDER, exist_ok=True)

ALLOWED_EXTENSIONS = {
    ".mp3",
    ".wav",
    ".m4a",
    ".aac",
    ".ogg",
    ".oga",
    ".flac",
    ".webm"
}

# -----------------------------------------
# TEXT CLEANING
# -----------------------------------------

def clean_text(value):
    """Remove HTML tags and clean text."""

    value = html.unescape(str(value or ""))
    value = re.sub(r"<[^>]*>", "", value)
    value = re.sub(r"\s+", " ", value)

    return value.strip()




# -----------------------------------------
# REMOVE STEP IMAGES
# -----------------------------------------

def add_step_images(recipe):
    """
    Ensure cooking instructions contain
    text only, without images.
    """

    steps = recipe.get("steps", [])

    if not isinstance(steps, list):
        recipe["steps"] = []
        return

    for step in steps:

        if isinstance(step, dict):

            step.pop("image_url", None)
            step.pop("image", None)
            step.pop("image_credit", None)
            step.pop("image_credit_url", None)


# -----------------------------------------
# VALIDATE RECIPE DATA
# -----------------------------------------

def validate_recipe(recipe):
    """Ensure recipe fields have usable data types."""

    if not isinstance(recipe, dict):
        raise ValueError("Invalid recipe data.")

    if not isinstance(recipe.get("ingredients"), list):
        recipe["ingredients"] = []

    if not isinstance(recipe.get("steps"), list):
        recipe["steps"] = []

    if not isinstance(recipe.get("health"), dict):
        recipe["health"] = {}

    if not isinstance(recipe.get("tips"), list):
        recipe["tips"] = []

    if not isinstance(recipe.get("estimated_fields"), list):
        recipe["estimated_fields"] = []

    for ingredient in recipe["ingredients"]:
        if isinstance(ingredient, dict):
            ingredient["quantity_estimated"] = bool(
                ingredient.get("quantity_estimated", False)
            )

    if not isinstance(recipe.get("time_estimates"), dict):
        recipe["time_estimates"] = {}

    health = recipe["health"]

    if not isinstance(health.get("advantages"), list):
        health["advantages"] = []

    if not isinstance(health.get("disadvantages"), list):
        health["disadvantages"] = []

    if not isinstance(health.get("nutrition"), dict):
        health["nutrition"] = {}

    health["nutrition_estimated"] = bool(
        health.get("nutrition_estimated", False)
    )

    if not isinstance(health.get("tips"), list):
        health["tips"] = []

    return recipe


# -----------------------------------------
# HOME PAGE
# -----------------------------------------

@app.route("/")
def home():

    return send_from_directory(
        app.root_path,
        "index.html"
    )


# -----------------------------------------
# SERVE GENERATED IMAGES
# -----------------------------------------

@app.route("/generated_images/<filename>")
def generated_image(filename):

    return send_from_directory(
        IMAGE_FOLDER,
        filename
    )


# -----------------------------------------
# TRANSCRIBE AUDIO AND GENERATE RECIPE
# -----------------------------------------

@app.route("/transcribe", methods=["POST"])
def transcribe():

    file_path = None

    try:

        # Check audio upload.
        if "audio" not in request.files:

            return jsonify({
                "error": "Please upload or record audio."
            }), 400

        audio = request.files["audio"]

        if not audio.filename:

            return jsonify({
                "error": "No audio file selected."
            }), 400

        filename = secure_filename(
            audio.filename
        )

        extension = os.path.splitext(
            filename
        )[1].lower()

        if extension not in ALLOWED_EXTENSIONS:

            return jsonify({
                "error": (
                    "Unsupported audio format. "
                    "Please upload an audio file."
                )
            }), 400

        # Save audio temporarily.
        filename = f"{uuid.uuid4().hex}{extension}"

        file_path = os.path.join(
            UPLOAD_FOLDER,
            filename
        )

        audio.save(file_path)

        if os.path.getsize(file_path) == 0:

            return jsonify({
                "error": "The selected audio file is empty."
            }), 400

        # ---------------------------------
        # GEMINI RECIPE GENERATION PROMPT
        # ---------------------------------

        prompt = """
You are an expert traditional Indian recipe assistant.

Listen carefully to the uploaded audio and convert the
spoken recipe into a structured digital recipe.

The speaker may use Telugu, English, Hindi or a mixture
of languages. Understand the recipe and return the
recipe content in English.

Return ONLY valid JSON using this structure:

{
  "recipe": {
    "recipe_name": "Recipe name in English",
    "description": "A short description in 2 or 3 sentences",
    "duration": "Total time",
    "preparation_time": "Preparation time",
    "cooking_time": "Cooking time",
    "process_time": "Cooking process time",
    "time_estimates": {
      "duration": false,
      "preparation_time": false,
      "cooking_time": false
    },
    "servings": "Number of servings",
    "image_url": "",
    "ingredients": [
      {
        "name": "Ingredient name",
        "quantity": "Ingredient quantity",
        "quantity_estimated": false
      }
    ],
    "steps": [
      {
        "step_number": 1,
        "instruction": "Detailed cooking instruction"
      }
    ],
    "health": {
      "advantages": [
        "Potential nutritional benefit"
      ],
      "disadvantages": [
        "Possible dietary concern"
      ],
      "nutrition": {
        "calories": "Approximate calories per serving",
        "protein": "Approximate protein per serving",
        "carbohydrates": "Approximate carbohydrates per serving",
        "fat": "Approximate fat per serving",
        "fiber": "Approximate fibre per serving"
      },
      "nutrition_estimated": false,
      "tips": [
        "Useful health-related tip"
      ]
    },
    "tips": [
      "Practical cooking tip"
    ],
    "estimated_fields": []
  }
}

RULES:

1. Understand the recipe accurately from the spoken audio.

2. Do not invent ingredients or cooking steps.

3. Maintain the original order of preparation.

4. Preserve quantities explicitly mentioned in the audio.

5. If an ingredient quantity is missing, estimate a sensible
   household quantity only when the ingredient and recipe make
   the estimate reasonably clear. Set quantity_estimated=true
   for every such estimate. If it cannot be estimated responsibly,
   write "Not specified" and set quantity_estimated=false.

6. Mark unclear ingredient names or instructions as "Unclear".

7. If preparation time, cooking time or total duration is missing,
   estimate a realistic time from the described recipe only when
   reasonable. Mark the corresponding time_estimates field true.
   Otherwise write "Not specified" and mark it false.

8. If the number of servings is not mentioned,
   write "Not specified".

9. Return ingredient names and cooking instructions
   in clear English.

10. Keep the description short and informative.

11. Provide detailed but easy-to-follow cooking steps.

12. Do not add images to individual cooking steps.

13. Provide practical cooking tips without repeating
    the cooking instructions.

14. Keep health advantages and disadvantages realistic
    and related to the ingredients.

15. Do not make medical claims or suggest that a recipe
    cures or treats diseases.

16. Provide approximate nutritional values per serving when the
    ingredients and quantities allow a reasonable estimate. Set
    nutrition_estimated=true whenever values are estimated.
    Nutrition estimates are approximate, not medical advice.

17. If nutrition cannot be estimated responsibly, use "Not available"
    and set nutrition_estimated=false.

18. Add a short human-readable entry to estimated_fields for every
    estimated quantity, time, or nutrition value. Never label an
    explicitly spoken value as estimated.

19. Keep image_url empty. The main recipe image
    will be searched separately.

20. Return valid JSON only, without Markdown,
    explanations or extra text.
"""

        # ---------------------------------
        # SEND AUDIO TO GEMINI
        # ---------------------------------

        logging.info("Uploading audio to Gemini.")

        audio_file = client.files.upload(
            file=file_path
        )

        logging.info("Generating structured recipe.")

        response = client.models.generate_content(
            model=GEMINI_MODEL,
            contents=[
                prompt,
                audio_file
            ],
            config=types.GenerateContentConfig(
                response_mime_type="application/json"
            )
        )

        if not response.text:

            raise ValueError(
                "Gemini returned an empty response."
            )

        result = json.loads(
            response.text
        )

        if (
            not isinstance(result, dict)
            or not isinstance(result.get("recipe"), dict)
        ):

            raise ValueError(
                "Gemini returned an invalid recipe response."
            )

        recipe = validate_recipe(
            result["recipe"]
        )

        # ---------------------------------
        # USE THE FIXED ANDAAZ SE IMAGE
        # ---------------------------------

        # Do not generate or search for a separate recipe image.
        # The frontend uses this single supplied Dadi ki Rasoi image.
        recipe["image_url"] = "/dadi-ki-rasoi.webp"
        recipe["image_credit"] = "Dadi ki Rasoi"
        recipe["image_credit_url"] = ""
        recipe["image_source"] = "provided"

        # ---------------------------------
        # REMOVE ALL STEP IMAGES
        # ---------------------------------

        add_step_images(recipe)

        logging.info(
            "Recipe generated successfully: %s",
            recipe.get("recipe_name")
        )

        return jsonify(result)

    except json.JSONDecodeError:

        logging.exception(
            "Invalid JSON returned by Gemini."
        )

        return jsonify({
            "error": (
                "Unable to process the recipe response. "
                "Please try again."
            )
        }), 500

    except Exception as error:

        logging.exception(
            "Recipe generation failed."
        )

        return jsonify({
            "error": (
                "Recipe generation failed. "
                "Please check your audio and try again."
            )
        }), 500

    finally:

        # Remove temporary local audio file.
        if file_path and os.path.exists(file_path):

            try:
                os.remove(file_path)

            except OSError:

                logging.exception(
                    "Unable to remove temporary audio file."
                )


# -----------------------------------------
# FILE SIZE ERROR
# -----------------------------------------

@app.errorhandler(413)
def file_too_large(error):

    return jsonify({
        "error": (
            "Audio file is too large. "
            "Maximum size is 20 MB."
        )
    }), 413


# -----------------------------------------
# RUN APPLICATION
# -----------------------------------------

if __name__ == "__main__":

    app.run(
        host="127.0.0.1",
        port=5000,
        debug=True
    )
