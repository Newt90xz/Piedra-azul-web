# Servidor de voz Pocket-TTS (Kyutai). Corre en CPU: se instala torch sin CUDA
# para no bajar varios GB que no se usan.
FROM python:3.12-slim
RUN pip install --no-cache-dir torch --index-url https://download.pytorch.org/whl/cpu \
 && pip install --no-cache-dir pocket-tts
# El modelo se descarga de Hugging Face la primera vez y queda en el volumen.
ENV HF_HOME=/modelos
EXPOSE 8000
# VOZ_ARCHIVO: voz clonada (.safetensors) dentro de despliegue/voz/; vacío = voz Lola.
CMD ["sh", "-c", "exec pocket-tts serve --language spanish --host 0.0.0.0 --port 8000 ${VOZ_ARCHIVO:+--default-voice /voces/$VOZ_ARCHIVO}"]
