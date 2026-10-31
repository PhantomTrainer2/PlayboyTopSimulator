# -*- coding: utf-8 -*-
"""
VTT Engine — Exportador de mapas para Blender.

Marca objetos da cena como elementos do Virtual Tabletop (paredes, portas, janelas,
luzes, notas, sons, zonas de reverb, água, espelhos, vidro, armadilhas, colisores...)
e exporta tudo em um único pacote `.vttmap` (um GLB 2.0 com metadados em `extras.vtt`).

Instalação: Edit > Preferences > Add-ons > Install... > selecione este arquivo > ative
"VTT Engine Exporter". O painel aparece na barra lateral (tecla N) da Viewport 3D, aba "VTT".

Convenção (ver docs/ARCHITECTURE.md e docs/IMPORT_PIPELINE.md):
  - Cada objeto marcado recebe a custom property `vtt` (dicionário) -> exportada como
    `extras.vtt` no nó glTF -> `object.userData.vtt` no Three.js.
  - Prefixos de nome (COL_, WALL_, DOOR_, ...) também são reconhecidos pelo importador;
    o operador "Auto-marcar por nome" converte prefixos em marcações.
"""

bl_info = {
    "name": "VTT Engine Exporter",
    "author": "VTT Engine",
    "version": (1, 2, 0),
    "blender": (3, 6, 0),
    "location": "View3D > Sidebar (N) > VTT",
    "description": "Marca objetos como paredes/portas/luzes/etc. e exporta mapas .vttmap (GLB + metadados) para o VTT Engine",
    "category": "Import-Export",
}

import json
import os
import re
import tempfile
import urllib.error
import urllib.parse
import urllib.request

import bpy
from bpy.props import (
    BoolProperty,
    EnumProperty,
    FloatProperty,
    FloatVectorProperty,
    IntProperty,
    PointerProperty,
    StringProperty,
)
from bpy.types import Operator, Panel, PropertyGroup
from bpy_extras.io_utils import ExportHelper


# ---------------------------------------------------------------------------
# Tabelas da convenção
# ---------------------------------------------------------------------------

# tipo interno (enum) -> (valor em extras.vtt.type, prefixo de nome)
VTT_TYPES = {
    "COLLIDER": ("collider", "COL_"),
    "WALL": ("wall", "WALL_"),
    "DOOR": ("door", "DOOR_"),
    "WINDOW": ("window", "WINDOW_"),
    "LIGHT": ("light", "LIGHT_"),
    "SPAWN": ("spawn", "SPAWN_"),
    "NOTE": ("note", "NOTE_"),
    "SOUND": ("sound", "SOUND_"),
    "REVERB": ("reverb", "REVERB_"),
    "WATER": ("water", "WATER_"),
    "MIRROR": ("mirror", "MIRROR_"),
    "GLASS": ("glass", "GLASS_"),
    "TRAP": ("trap", "TRAP_"),
}

PREFIX_TO_TYPE = {prefix: key for key, (_v, prefix) in VTT_TYPES.items()}

TYPE_ITEMS = [
    ("NONE", "Nenhum", "Objeto comum (sem metadados VTT)", "X", 0),
    ("COLLIDER", "Colisor", "Bloqueia movimento (contorno XZ do bounding box); malha fica invisível", "MOD_PHYSICS", 1),
    ("WALL", "Parede", "Bloqueia movimento e visão", "MOD_BUILD", 2),
    ("DOOR", "Porta", "Porta inteligente (aberta/fechada/trancada/destruída)", "OBJECT_DATAMODE", 3),
    ("WINDOW", "Janela", "Bloqueia movimento; deixa luz e visão passarem", "MESH_PLANE", 4),
    ("LIGHT", "Luz", "Fonte de luz dinâmica (com animação opcional)", "LIGHT", 5),
    ("SPAWN", "Spawn", "Ponto de spawn (vira nota do mestre)", "EMPTY_SINGLE_ARROW", 6),
    ("NOTE", "Nota", "Nota espacial com texto", "TEXT", 7),
    ("SOUND", "Som", "Fonte de som espacial", "SPEAKER", 8),
    ("REVERB", "Reverb", "Zona de reverberação (caixa)", "OUTLINER_OB_FORCE_FIELD", 9),
    ("WATER", "Água", "Substitui a malha por água dinâmica", "MOD_OCEAN", 10),
    ("MIRROR", "Espelho", "Substitui por espelho planar", "MOD_MIRROR", 11),
    ("GLASS", "Vidro", "Aplica material de vidro", "MATERIAL", 12),
    ("TRAP", "Armadilha", "Zona de armadilha (oculta para jogadores)", "ERROR", 13),
]

DOOR_STATE_ITEMS = [
    ("closed", "Fechada", ""),
    ("open", "Aberta", ""),
    ("locked", "Trancada", ""),
    ("destroyed", "Destruída", ""),
]

SWING_ITEMS = [
    ("1", "Normal", "Abre para um lado"),
    ("-1", "Invertida", "Abre para o outro lado"),
]

LIGHT_TYPE_ITEMS = [
    ("point", "Pontual", "Lâmpadas, tochas, fogueiras"),
    ("spot", "Spot", "Lanternas, faróis"),
    ("directional", "Direcional", "Sol, lua"),
]

LIGHT_ANIM_ITEMS = [
    ("none", "Nenhuma", ""),
    ("flicker", "Tremulação (tocha)", ""),
    ("pulse", "Pulso mágico", ""),
    ("strobe", "Falha elétrica", ""),
]

REVERB_ITEMS = [
    ("cave", "Caverna", ""),
    ("carpet", "Sala acarpetada", ""),
    ("metal", "Corredor metálico", ""),
    ("hall", "Salão", ""),
    ("bathroom", "Banheiro", ""),
    ("forest", "Floresta", ""),
]

BRACKET_KEYWORDS = {
    "DOOR": {k for k, _n, _d in DOOR_STATE_ITEMS},
    "LIGHT": {k for k, _n, _d in LIGHT_ANIM_ITEMS} | {k for k, _n, _d in LIGHT_TYPE_ITEMS},
    "REVERB": {k for k, _n, _d in REVERB_ITEMS},
}


# ---------------------------------------------------------------------------
# Utilidades
# ---------------------------------------------------------------------------

def _linear_to_srgb(c):
    if c <= 0.0031308:
        return max(0.0, c * 12.92)
    return min(1.0, 1.055 * (c ** (1.0 / 2.4)) - 0.055)


def _srgb_to_linear(c):
    if c <= 0.04045:
        return c / 12.92
    return ((c + 0.055) / 1.055) ** 2.4


def color_to_hex(col):
    """Cor linear do Blender (0..1) -> '#rrggbb' em sRGB."""
    r, g, b = (_linear_to_srgb(float(v)) for v in col[:3])
    return "#%02x%02x%02x" % (round(r * 255), round(g * 255), round(b * 255))


def hex_to_color(hx):
    m = re.match(r"^#?([0-9a-fA-F]{6})$", hx or "")
    if not m:
        return None
    n = int(m.group(1), 16)
    return tuple(_srgb_to_linear(((n >> s) & 255) / 255.0) for s in (16, 8, 0))


def split_name(name):
    """'DOOR_Entrada[locked,swing=-1]' -> ('DOOR_', 'Entrada', ['locked', 'swing=-1'])."""
    prefix = None
    for p in PREFIX_TO_TYPE:
        # prefixos são sensíveis a maiúsculas (convenção: DOOR_, WALL_...)
        if name.startswith(p):
            prefix = p
            name = name[len(p):]
            break
    params = []
    m = re.match(r"^(.*?)\[([^\]]*)\]\s*(\.\d+)?$", name)
    if m:
        name = m.group(1) + (m.group(3) or "")
        params = [t.strip() for t in m.group(2).split(",") if t.strip()]
    return prefix, name, params


def build_vtt_dict(props, obj):
    """Gera o dicionário `vtt` (JSON) a partir das propriedades da UI."""
    t = props.vtt_type
    if t == "NONE":
        return None
    d = {"type": VTT_TYPES[t][0], "version": 1}
    if props.label.strip():
        d["name"] = props.label.strip()
    if props.gm_only:
        d["hidden"] = True

    if t == "DOOR":
        d["state"] = props.door_state
        d["swing"] = int(props.door_swing)
    elif t == "WINDOW":
        d["curtains"] = bool(props.window_curtains)
    elif t == "LIGHT":
        light = {
            "type": props.light_type,
            "color": color_to_hex(props.light_color),
            "intensity": round(float(props.light_intensity), 4),
            "distance": round(float(props.light_distance), 4),
            "animation": props.light_animation,
            "castShadow": bool(props.light_cast_shadow),
        }
        if props.light_type == "spot":
            light["angle"] = round(float(props.light_angle), 4)
            light["penumbra"] = round(float(props.light_penumbra), 4)
        if props.light_animation != "none":
            light["animSpeed"] = round(float(props.light_anim_speed), 4)
            light["animStrength"] = round(float(props.light_anim_strength), 4)
        # Luz real do Blender também sai via KHR_lights_punctual; estes extras
        # complementam (animação/sombra) e permitem luz em Empties.
        light["fromBlenderLight"] = obj is not None and obj.type == "LIGHT"
        d["light"] = light
    elif t == "NOTE":
        d["title"] = props.note_title
        d["text"] = props.note_text
        d["icon"] = props.note_icon
    elif t == "SPAWN":
        d["text"] = props.note_text
    elif t == "SOUND":
        d["url"] = props.sound_url
        d["volume"] = round(float(props.sound_volume), 4)
        d["loop"] = bool(props.sound_loop)
        d["refDistance"] = round(float(props.sound_ref_distance), 4)
        d["maxDistance"] = round(float(props.sound_max_distance), 4)
    elif t == "REVERB":
        d["preset"] = props.reverb_preset
        d["wet"] = round(float(props.reverb_wet), 4)
    elif t == "WATER":
        d["shallowColor"] = color_to_hex(props.water_shallow)
        d["deepColor"] = color_to_hex(props.water_deep)
        d["waveHeight"] = round(float(props.water_wave_height), 4)
        d["waveSpeed"] = round(float(props.water_wave_speed), 4)
        d["foam"] = bool(props.water_foam)
    elif t == "GLASS":
        d["ior"] = round(float(props.glass_ior), 4)
        d["color"] = color_to_hex(props.glass_tint)
        d["roughness"] = round(float(props.glass_roughness), 4)
        d["dispersion"] = round(float(props.glass_dispersion), 4)
    elif t == "TRAP":
        d["hidden"] = True
        d["damage"] = props.trap_damage
        d["message"] = props.trap_message
        d["saveFormula"] = props.trap_save_formula
        d["dc"] = int(props.trap_dc)
        d["once"] = bool(props.trap_once)
        d["sound"] = props.trap_sound
        d["vfx"] = props.trap_vfx
    elif t in ("WALL", "COLLIDER"):
        d["blocksVision"] = bool(props.blocks_vision) if t == "WALL" else False
    return d


def sync_object(obj):
    """Escreve (ou remove) a custom property `vtt` do objeto a partir da UI."""
    props = getattr(obj, "vtt_ui", None)
    if props is None:
        return
    d = build_vtt_dict(props, obj)
    if d is None:
        if "vtt" in obj.keys():
            del obj["vtt"]
    else:
        obj["vtt"] = d


def _on_prop_update(self, _context):
    obj = self.id_data
    if isinstance(obj, bpy.types.Object):
        sync_object(obj)


def apply_name_params(props, vtt_key, params):
    """Aplica parâmetros entre colchetes do nome às propriedades da UI."""
    for tok in params:
        key, _, val = tok.partition("=")
        key = key.strip().lower()
        val = val.strip()
        if not val:
            # palavra-chave solta: estado/animação/preset
            if vtt_key == "DOOR" and key in BRACKET_KEYWORDS["DOOR"]:
                props.door_state = key
            elif vtt_key == "LIGHT" and key in {k for k, _n, _d in LIGHT_ANIM_ITEMS}:
                props.light_animation = key
            elif vtt_key == "LIGHT" and key in {k for k, _n, _d in LIGHT_TYPE_ITEMS}:
                props.light_type = key
            elif vtt_key == "REVERB" and key in BRACKET_KEYWORDS["REVERB"]:
                props.reverb_preset = key
            elif vtt_key == "WINDOW" and key == "curtains":
                props.window_curtains = True
            elif key == "hidden":
                props.gm_only = True
            continue
        try:
            if key == "swing" and vtt_key == "DOOR":
                props.door_swing = "-1" if float(val) < 0 else "1"
            elif key == "intensity":
                props.light_intensity = float(val)
            elif key == "distance":
                props.light_distance = float(val)
            elif key == "color":
                col = hex_to_color(val)
                if col and vtt_key == "LIGHT":
                    props.light_color = col
            elif key == "wet":
                props.reverb_wet = float(val)
            elif key == "volume":
                props.sound_volume = float(val)
            elif key == "url":
                props.sound_url = val
            elif key == "damage":
                props.trap_damage = val
            elif key == "dc":
                props.trap_dc = int(float(val))
        except (ValueError, TypeError):
            pass


# ---------------------------------------------------------------------------
# Propriedades
# ---------------------------------------------------------------------------

class VTT_ObjectProps(PropertyGroup):
    vtt_type: EnumProperty(name="Tipo VTT", items=TYPE_ITEMS, default="NONE", update=_on_prop_update)
    label: StringProperty(name="Nome no VTT", description="Opcional: nome exibido no VTT (padrão: nome do objeto)", default="", update=_on_prop_update)
    gm_only: BoolProperty(name="Só o mestre vê", description="Entidade começa oculta (camada do mestre)", default=False, update=_on_prop_update)
    blocks_vision: BoolProperty(name="Bloqueia visão", default=True, update=_on_prop_update)

    door_state: EnumProperty(name="Estado", items=DOOR_STATE_ITEMS, default="closed", update=_on_prop_update)
    door_swing: EnumProperty(name="Abertura", items=SWING_ITEMS, default="1", update=_on_prop_update)

    window_curtains: BoolProperty(name="Cortinas fechadas", description="Cortinas bloqueiam luz e visão", default=False, update=_on_prop_update)

    light_type: EnumProperty(name="Tipo de luz", items=LIGHT_TYPE_ITEMS, default="point", update=_on_prop_update)
    light_color: FloatVectorProperty(name="Cor", subtype="COLOR", size=3, min=0.0, max=1.0, default=(1.0, 0.62, 0.3), update=_on_prop_update)
    light_intensity: FloatProperty(name="Intensidade (cd)", min=0.0, soft_max=500.0, default=20.0, update=_on_prop_update)
    light_distance: FloatProperty(name="Alcance (m)", min=0.0, soft_max=100.0, default=10.0, unit="LENGTH", update=_on_prop_update)
    light_angle: FloatProperty(name="Ângulo", subtype="ANGLE", min=0.01, max=1.57, default=0.6, update=_on_prop_update)
    light_penumbra: FloatProperty(name="Penumbra", min=0.0, max=1.0, default=0.3, update=_on_prop_update)
    light_animation: EnumProperty(name="Animação", items=LIGHT_ANIM_ITEMS, default="none", update=_on_prop_update)
    light_anim_speed: FloatProperty(name="Velocidade", min=0.0, soft_max=10.0, default=1.0, update=_on_prop_update)
    light_anim_strength: FloatProperty(name="Força", min=0.0, max=1.0, default=0.5, update=_on_prop_update)
    light_cast_shadow: BoolProperty(name="Projeta sombra", default=True, update=_on_prop_update)

    note_title: StringProperty(name="Título", default="", update=_on_prop_update)
    note_text: StringProperty(name="Texto", default="", update=_on_prop_update)
    note_icon: StringProperty(name="Ícone", description="Emoji ou caractere do ícone", default="📜", update=_on_prop_update)

    sound_url: StringProperty(name="URL / arquivo", description="URL do áudio (ou nome do asset enviado ao VTT)", default="", update=_on_prop_update)
    sound_volume: FloatProperty(name="Volume", min=0.0, max=1.0, default=0.8, update=_on_prop_update)
    sound_loop: BoolProperty(name="Loop", default=True, update=_on_prop_update)
    sound_ref_distance: FloatProperty(name="Dist. referência", min=0.01, default=2.0, unit="LENGTH", update=_on_prop_update)
    sound_max_distance: FloatProperty(name="Dist. máxima", min=0.1, default=30.0, unit="LENGTH", update=_on_prop_update)

    reverb_preset: EnumProperty(name="Ambiente", items=REVERB_ITEMS, default="cave", update=_on_prop_update)
    reverb_wet: FloatProperty(name="Mistura (wet)", min=0.0, max=1.0, default=0.5, update=_on_prop_update)

    water_shallow: FloatVectorProperty(name="Cor rasa", subtype="COLOR", size=3, min=0.0, max=1.0, default=(0.1, 0.45, 0.5), update=_on_prop_update)
    water_deep: FloatVectorProperty(name="Cor funda", subtype="COLOR", size=3, min=0.0, max=1.0, default=(0.01, 0.06, 0.12), update=_on_prop_update)
    water_wave_height: FloatProperty(name="Altura das ondas", min=0.0, soft_max=2.0, default=0.08, update=_on_prop_update)
    water_wave_speed: FloatProperty(name="Velocidade", min=0.0, soft_max=5.0, default=1.0, update=_on_prop_update)
    water_foam: BoolProperty(name="Espuma", default=True, update=_on_prop_update)

    glass_ior: FloatProperty(name="IOR", min=1.0, max=2.5, default=1.5, update=_on_prop_update)
    glass_tint: FloatVectorProperty(name="Tonalidade", subtype="COLOR", size=3, min=0.0, max=1.0, default=(0.9, 0.95, 1.0), update=_on_prop_update)
    glass_roughness: FloatProperty(name="Rugosidade", min=0.0, max=1.0, default=0.05, update=_on_prop_update)
    glass_dispersion: FloatProperty(name="Aberração cromática", min=0.0, soft_max=10.0, default=1.0, update=_on_prop_update)

    trap_damage: StringProperty(name="Dano (fórmula)", default="2d6", update=_on_prop_update)
    trap_message: StringProperty(name="Mensagem", default="Uma armadilha foi disparada!", update=_on_prop_update)
    trap_save_formula: StringProperty(name="Teste de resistência", description="Ex.: 1d20 + @mod.DES", default="", update=_on_prop_update)
    trap_dc: IntProperty(name="CD", min=0, default=15, update=_on_prop_update)
    trap_once: BoolProperty(name="Dispara uma vez", default=True, update=_on_prop_update)
    trap_sound: StringProperty(name="Som", default="trap", update=_on_prop_update)
    trap_vfx: StringProperty(name="Efeito visual", default="explosion", update=_on_prop_update)


# ---------------------------------------------------------------------------
# Operadores
# ---------------------------------------------------------------------------

def _selected_objects(context):
    objs = list(getattr(context, "selected_objects", []) or [])
    if not objs and context.active_object:
        objs = [context.active_object]
    return objs


SKY_ITEMS = [
    ("auto", "Automático (pela hora)", ""),
    ("day", "Dia ensolarado", ""),
    ("afternoon", "Tarde / pôr do sol", ""),
    ("night", "Noite estrelada", ""),
    ("cloudy", "Nublado", ""),
    ("rain", "Chuvoso", ""),
    ("storm", "Tempestade", ""),
]


class VTT_SceneProps(PropertyGroup):
    """Configurações da cena VTT exportadas em scenes[0].extras.vtt_scene."""
    scene_name: StringProperty(name="Nome da cena no VTT", default="")
    sky_preset: EnumProperty(name="Céu / clima", items=SKY_ITEMS, default="auto")
    time_of_day: FloatProperty(name="Hora do dia", default=14.0, min=0.0, max=24.0)
    indoor: BoolProperty(name="Ambiente interno (sem céu)", default=False)
    grid_size: FloatProperty(name="Tamanho da célula", default=1.5, min=0.01)
    grid_unit: EnumProperty(name="Unidade", items=[("m", "Metros", ""), ("ft", "Pés", ""), ("in", "Polegadas", "")], default="m")
    show_grid: BoolProperty(name="Mostrar grade", default=True)
    fog_enabled: BoolProperty(name="Névoa volumétrica", default=False)
    fog_density: FloatProperty(name="Densidade", default=0.03, min=0.0, max=0.3)
    fog_color: FloatVectorProperty(name="Cor da névoa", subtype="COLOR", size=3, min=0.0, max=1.0, default=(0.6, 0.64, 0.69))
    ambient: FloatProperty(name="Luz ambiente", default=1.0, min=0.0, max=3.0)
    # envio direto para a mesa
    push_link: StringProperty(name="Link de envio", default="", description="Cole aqui o link gerado no VTT (Biblioteca > Conectar Blender / Unity)")
    push_mode: EnumProperty(name="Chegar como", items=[
        ("scene", "Nova cena", "O mestre importa como uma cena nova"),
        ("map", "Na cena atual", "Adiciona à cena aberta no VTT"),
        ("object", "Objeto", "Um objeto solto na cena atual (use 'Somente selecionados')"),
    ], default="scene")
    push_selected: BoolProperty(name="Somente selecionados", default=False)


def scene_settings_dict(scene):
    p = scene.vtt_scene_ui
    col = "#%02x%02x%02x" % tuple(int(max(0, min(1, c)) * 255) for c in p.fog_color)
    return {
        "type": "scene", "version": 1,
        "name": p.scene_name or scene.name,
        "sky": p.sky_preset, "time": round(p.time_of_day, 3), "indoor": bool(p.indoor),
        "grid": round(p.grid_size, 4), "unit": p.grid_unit, "showGrid": bool(p.show_grid),
        "fog": bool(p.fog_enabled), "fogDensity": round(p.fog_density, 4), "fogColor": col,
        "ambient": round(p.ambient, 3),
    }


class VTT_OT_mark_selected(Operator):
    """Marca todos os objetos selecionados com o tipo VTT escolhido"""
    bl_idname = "vtt.mark_selected"
    bl_label = "Marcar selecionados"
    bl_options = {"REGISTER", "UNDO"}

    vtt_type: EnumProperty(name="Tipo VTT", items=TYPE_ITEMS, default="WALL")

    def execute(self, context):
        objs = _selected_objects(context)
        for obj in objs:
            obj.vtt_ui.vtt_type = self.vtt_type
            if self.vtt_type == "LIGHT" and obj.type == "LIGHT":
                _copy_blender_light(obj)
            sync_object(obj)
        self.report({"INFO"}, "%d objeto(s) marcados como %s" % (len(objs), self.vtt_type))
        return {"FINISHED"}


class VTT_OT_copy_to_selected(Operator):
    """Copia as configurações VTT do objeto ativo para os demais selecionados"""
    bl_idname = "vtt.copy_to_selected"
    bl_label = "Copiar para selecionados"
    bl_options = {"REGISTER", "UNDO"}

    @classmethod
    def poll(cls, context):
        return context.active_object is not None

    def execute(self, context):
        src = context.active_object.vtt_ui
        n = 0
        for obj in _selected_objects(context):
            if obj == context.active_object:
                continue
            dst = obj.vtt_ui
            for prop in src.bl_rna.properties:
                pid = prop.identifier
                if pid in ("rna_type", "name", "label"):
                    continue
                try:
                    setattr(dst, pid, getattr(src, pid))
                except (AttributeError, TypeError):
                    pass
            sync_object(obj)
            n += 1
        self.report({"INFO"}, "Configurações copiadas para %d objeto(s)" % n)
        return {"FINISHED"}


class VTT_OT_clear(Operator):
    """Remove a marcação VTT dos objetos selecionados"""
    bl_idname = "vtt.clear"
    bl_label = "Limpar marcação"
    bl_options = {"REGISTER", "UNDO"}

    def execute(self, context):
        objs = _selected_objects(context)
        for obj in objs:
            obj.vtt_ui.vtt_type = "NONE"
            if "vtt" in obj.keys():
                del obj["vtt"]
        self.report({"INFO"}, "Marcação removida de %d objeto(s)" % len(objs))
        return {"FINISHED"}


def _copy_blender_light(obj):
    """Pré-preenche as propriedades de luz a partir de uma luz real do Blender."""
    light = obj.data
    p = obj.vtt_ui
    kind = {"POINT": "point", "SPOT": "spot", "SUN": "directional", "AREA": "point"}.get(light.type, "point")
    p.light_type = kind
    p.light_color = tuple(light.color)
    if kind == "spot":
        p.light_angle = min(1.57, float(light.spot_size) / 2.0)
        p.light_penumbra = float(light.spot_blend)
    if getattr(light, "use_custom_distance", False):
        p.light_distance = float(light.cutoff_distance)
    p.light_cast_shadow = bool(getattr(light, "use_shadow", True))


class VTT_OT_auto_mark(Operator):
    """Marca objetos automaticamente a partir dos prefixos de nome (DOOR_, WALL_, LIGHT_...)"""
    bl_idname = "vtt.auto_mark"
    bl_label = "Auto-marcar por nome"
    bl_options = {"REGISTER", "UNDO"}

    only_selected: BoolProperty(name="Somente selecionados", default=False)

    def execute(self, context):
        objs = _selected_objects(context) if self.only_selected else list(context.scene.objects)
        count = 0
        for obj in objs:
            prefix, _base, params = split_name(obj.name)
            if not prefix:
                continue
            key = PREFIX_TO_TYPE[prefix]
            obj.vtt_ui.vtt_type = key
            if key == "LIGHT" and obj.type == "LIGHT":
                _copy_blender_light(obj)
            apply_name_params(obj.vtt_ui, key, params)
            sync_object(obj)
            count += 1
        self.report({"INFO"}, "%d objeto(s) marcados a partir do nome" % count)
        return {"FINISHED"}


class VTT_OT_validate(Operator):
    """Lista os objetos marcados e aponta problemas comuns"""
    bl_idname = "vtt.validate"
    bl_label = "Validar mapa"

    def execute(self, context):
        lines, warnings = [], []
        scene = context.scene
        for obj in scene.objects:
            props = getattr(obj, "vtt_ui", None)
            if props is None or props.vtt_type == "NONE":
                prefix, _b, _p = split_name(obj.name)
                if prefix:
                    warnings.append("%s: tem prefixo %s mas não está marcado (use Auto-marcar)" % (obj.name, prefix))
                continue
            sync_object(obj)
            t = props.vtt_type
            lines.append("%-10s %s" % (VTT_TYPES[t][0], obj.name))
            if t in ("WALL", "DOOR", "WINDOW", "COLLIDER", "WATER", "MIRROR", "GLASS") and obj.type != "MESH":
                warnings.append("%s: tipo %s normalmente precisa ser uma malha" % (obj.name, VTT_TYPES[t][0]))
            if t == "SOUND" and not props.sound_url.strip():
                warnings.append("%s: som sem URL/arquivo" % obj.name)
            if t == "NOTE" and not (props.note_text.strip() or props.note_title.strip()):
                warnings.append("%s: nota vazia" % obj.name)
            if any(abs(s - 1.0) > 1e-4 for s in obj.scale) and t in ("DOOR", "WINDOW"):
                warnings.append("%s: escala não aplicada (Ctrl+A > Scale recomendado)" % obj.name)
        if abs(scene.unit_settings.scale_length - 1.0) > 1e-6:
            warnings.append("Unit Scale da cena é %.3f — o VTT usa metros (1.0)" % scene.unit_settings.scale_length)

        for l in lines:
            print("[VTT] " + l)
        for w in warnings:
            print("[VTT] AVISO: " + w)

        def draw(menu, _ctx):
            col = menu.layout.column()
            col.label(text="%d objeto(s) marcados, %d aviso(s)" % (len(lines), len(warnings)))
            for l in lines[:40]:
                col.label(text=l, icon="CHECKMARK")
            if len(lines) > 40:
                col.label(text="... (lista completa no console)")
            for w in warnings[:20]:
                col.label(text=w, icon="ERROR")

        context.window_manager.popup_menu(draw, title="Validação VTT", icon="INFO")
        self.report({"WARNING"} if warnings else {"INFO"},
                    "%d marcado(s), %d aviso(s)" % (len(lines), len(warnings)))
        return {"FINISHED"}


def _export_glb_defensive(filepath, use_selection, apply_modifiers, export_animations, export_cameras=True):
    """Chama o exportador glTF tolerando nomes de opções que mudam entre versões."""
    kwargs = {
        "filepath": filepath,
        "export_format": "GLB",
        "export_extras": True,
        "export_lights": True,
        "export_apply": apply_modifiers,
        "export_yup": True,
        "export_cameras": export_cameras,
        "export_animations": export_animations,
        "export_texcoords": True,
        "export_normals": True,
        "export_materials": "EXPORT",
        "export_image_format": "AUTO",
        "use_selection": use_selection,
        "check_existing": False,
    }
    required = {"filepath", "export_format"}
    for _attempt in range(len(kwargs) + 1):
        try:
            return bpy.ops.export_scene.gltf(**kwargs)
        except TypeError as exc:
            msg = str(exc)
            m = re.search(r'keyword "([^"]+)"', msg) or re.search(r"'([^']+)'", msg)
            bad = m.group(1) if m else None
            if bad and bad in kwargs and bad not in required:
                print("[VTT] Opção '%s' não suportada nesta versão do Blender; ignorando." % bad)
                del kwargs[bad]
                continue
            # não deu para identificar: remove a última opção opcional e tenta de novo
            optional = [k for k in kwargs if k not in required]
            if not optional:
                raise
            print("[VTT] Erro do exportador (%s); removendo '%s' e tentando novamente." % (msg, optional[-1]))
            del kwargs[optional[-1]]
    raise RuntimeError("Não foi possível exportar o GLB")


class VTT_OT_export(Operator, ExportHelper):
    """Exporta a cena como pacote .vttmap (GLB 2.0 com metadados VTT em extras)"""
    bl_idname = "vtt.export_vttmap"
    bl_label = "Exportar mapa VTT (.vttmap)"
    bl_options = {"REGISTER"}

    filename_ext = ".vttmap"
    filter_glob: StringProperty(default="*.vttmap;*.glb", options={"HIDDEN"})

    use_selection: BoolProperty(name="Somente selecionados", default=False)
    apply_modifiers: BoolProperty(name="Aplicar modificadores", default=True)
    export_animations: BoolProperty(name="Exportar animações", default=True)
    auto_mark: BoolProperty(name="Auto-marcar por prefixo antes", default=True)
    also_glb: BoolProperty(name="Salvar também uma cópia .glb", default=False)
    export_cameras: BoolProperty(name="Câmeras viram shots do Diretor", default=True)

    def execute(self, context):
        if self.auto_mark:
            bpy.ops.vtt.auto_mark(only_selected=False)
        for obj in context.scene.objects:
            if getattr(obj, "vtt_ui", None) is not None and obj.vtt_ui.vtt_type != "NONE":
                sync_object(obj)

        # configurações da cena (céu, hora, grade, névoa) → scenes[0].extras.vtt_scene
        context.scene["vtt_scene"] = scene_settings_dict(context.scene)

        target = bpy.path.ensure_ext(self.filepath, ".vttmap")
        base, _ext = os.path.splitext(target)
        tmp_glb = base + ".vtt_tmp.glb"
        try:
            result = _export_glb_defensive(tmp_glb, self.use_selection, self.apply_modifiers, self.export_animations, self.export_cameras)
        except Exception as exc:  # noqa: BLE001 — queremos reportar qualquer falha ao usuário
            self.report({"ERROR"}, "Falha ao exportar: %s" % exc)
            return {"CANCELLED"}
        if "FINISHED" not in result:
            self.report({"ERROR"}, "O exportador glTF não concluiu")
            return {"CANCELLED"}

        produced = tmp_glb
        if not os.path.exists(produced):
            # algumas versões forçam a extensão .glb
            alt = os.path.splitext(tmp_glb)[0] + ".glb"
            if os.path.exists(alt):
                produced = alt
            else:
                self.report({"ERROR"}, "Arquivo exportado não encontrado: %s" % tmp_glb)
                return {"CANCELLED"}

        if self.also_glb:
            with open(produced, "rb") as src, open(base + ".glb", "wb") as dst:
                dst.write(src.read())
        os.replace(produced, target)
        size_kb = os.path.getsize(target) / 1024.0
        self.report({"INFO"}, "Mapa exportado: %s (%.0f KB)" % (target, size_kb))
        return {"FINISHED"}


def _push_url(link, **params):
    """Acrescenta parâmetros (name, mode, from) ao link de envio do VTT."""
    link = (link or "").strip()
    if not link:
        raise ValueError("Cole o link de envio (no VTT: Biblioteca > Conectar Blender / Unity)")
    if "/push" not in link or "key=" not in link:
        raise ValueError("Link inválido: deve conter /push?key=...")
    sep = "&" if "?" in link else "?"
    return link + sep + urllib.parse.urlencode(params)


class VTT_OT_push_test(Operator):
    """Testa o link de envio (a mesa precisa estar rodando)"""
    bl_idname = "vtt.push_test"
    bl_label = "Testar conexão"

    def execute(self, context):
        sp = context.scene.vtt_scene_ui
        try:
            with urllib.request.urlopen(_push_url(sp.push_link, **{"from": "Blender"}), timeout=8) as r:
                data = json.loads(r.read().decode("utf-8"))
        except urllib.error.HTTPError as exc:
            self.report({"ERROR"}, "VTT recusou: %s" % exc.read().decode("utf-8", "ignore")[:200])
            return {"CANCELLED"}
        except Exception as exc:  # noqa: BLE001
            self.report({"ERROR"}, "Sem conexão com a mesa: %s" % exc)
            return {"CANCELLED"}
        gm = "mestre online" if data.get("gmOnline") else "nenhum mestre conectado agora"
        self.report({"INFO"}, "Conectado à mesa \"%s\" (%s)" % (data.get("room", "?"), gm))
        return {"FINISHED"}


class VTT_OT_push(Operator):
    """Exporta a cena (ou os selecionados) e envia direto para a mesa do VTT"""
    bl_idname = "vtt.push"
    bl_label = "Enviar para o VTT"
    bl_options = {"REGISTER"}

    def execute(self, context):
        sp = context.scene.vtt_scene_ui
        bpy.ops.vtt.auto_mark(only_selected=False)
        for obj in context.scene.objects:
            if getattr(obj, "vtt_ui", None) is not None and obj.vtt_ui.vtt_type != "NONE":
                sync_object(obj)
        context.scene["vtt_scene"] = scene_settings_dict(context.scene)
        selected = sp.push_selected or sp.push_mode == "object"
        tmp = os.path.join(tempfile.gettempdir(), "vtt_push_%d.glb" % os.getpid())
        try:
            result = _export_glb_defensive(tmp, selected, True, True, sp.push_mode != "object")
        except Exception as exc:  # noqa: BLE001
            self.report({"ERROR"}, "Falha ao exportar: %s" % exc)
            return {"CANCELLED"}
        if "FINISHED" not in result or not os.path.exists(tmp):
            self.report({"ERROR"}, "O exportador glTF não gerou o arquivo")
            return {"CANCELLED"}
        base = (sp.scene_name or context.scene.name or "cena").strip() or "cena"
        if sp.push_mode == "object" and context.active_object is not None:
            base = context.active_object.name
        name = re.sub(r"[^\w\- ]+", "_", base) + ".vttmap"
        try:
            url = _push_url(sp.push_link, name=name, mode=sp.push_mode, **{"from": "Blender"})
            with open(tmp, "rb") as f:
                body = f.read()
            req = urllib.request.Request(url, data=body, method="POST", headers={"Content-Type": "application/octet-stream"})
            with urllib.request.urlopen(req, timeout=120) as r:
                data = json.loads(r.read().decode("utf-8"))
        except urllib.error.HTTPError as exc:
            self.report({"ERROR"}, "VTT recusou: %s" % exc.read().decode("utf-8", "ignore")[:200])
            return {"CANCELLED"}
        except Exception as exc:  # noqa: BLE001
            self.report({"ERROR"}, "Falha ao enviar: %s" % exc)
            return {"CANCELLED"}
        finally:
            try:
                os.remove(tmp)
            except OSError:
                pass
        if data.get("delivered"):
            self.report({"INFO"}, "Enviado (%.0f KB) — o mestre vai escolher como importar na mesa" % (len(body) / 1024.0))
        else:
            self.report({"WARNING"}, "Enviado e salvo na biblioteca da mesa (nenhum mestre online para importar agora)")
        return {"FINISHED"}


# ---------------------------------------------------------------------------
# Painel
# ---------------------------------------------------------------------------

class VTT_PT_panel(Panel):
    bl_label = "VTT Engine"
    bl_idname = "VTT_PT_panel"
    bl_space_type = "VIEW_3D"
    bl_region_type = "UI"
    bl_category = "VTT"

    def draw(self, context):
        layout = self.layout
        obj = context.active_object

        box = layout.box()
        box.label(text="Marcar selecionados como:", icon="BOOKMARKS")
        grid = box.grid_flow(row_major=True, columns=2, even_columns=True, align=True)
        for key, label, _desc, icon, _n in TYPE_ITEMS[1:]:
            op = grid.operator("vtt.mark_selected", text=label, icon=icon)
            op.vtt_type = key
        row = box.row(align=True)
        row.operator("vtt.copy_to_selected", icon="DUPLICATE")
        row.operator("vtt.clear", icon="X")

        if obj is None:
            layout.label(text="Nenhum objeto ativo")
        else:
            p = obj.vtt_ui
            box = layout.box()
            box.label(text=obj.name, icon="OBJECT_DATA")
            box.prop(p, "vtt_type")
            t = p.vtt_type
            if t != "NONE":
                box.prop(p, "label")
                if t != "TRAP":
                    box.prop(p, "gm_only")
            if t == "WALL":
                box.prop(p, "blocks_vision")
            elif t == "DOOR":
                box.prop(p, "door_state")
                box.prop(p, "door_swing")
            elif t == "WINDOW":
                box.prop(p, "window_curtains")
            elif t == "LIGHT":
                if obj.type == "LIGHT":
                    box.label(text="Luz do Blender: exportada via KHR_lights_punctual", icon="INFO")
                box.prop(p, "light_type")
                box.prop(p, "light_color")
                box.prop(p, "light_intensity")
                box.prop(p, "light_distance")
                if p.light_type == "spot":
                    box.prop(p, "light_angle")
                    box.prop(p, "light_penumbra")
                box.prop(p, "light_cast_shadow")
                box.prop(p, "light_animation")
                if p.light_animation != "none":
                    row = box.row(align=True)
                    row.prop(p, "light_anim_speed")
                    row.prop(p, "light_anim_strength")
            elif t == "NOTE":
                box.prop(p, "note_title")
                box.prop(p, "note_text")
                box.prop(p, "note_icon")
            elif t == "SPAWN":
                box.prop(p, "note_text", text="Descrição")
            elif t == "SOUND":
                box.prop(p, "sound_url")
                box.prop(p, "sound_volume")
                box.prop(p, "sound_loop")
                row = box.row(align=True)
                row.prop(p, "sound_ref_distance")
                row.prop(p, "sound_max_distance")
            elif t == "REVERB":
                box.prop(p, "reverb_preset")
                box.prop(p, "reverb_wet")
            elif t == "WATER":
                box.prop(p, "water_shallow")
                box.prop(p, "water_deep")
                box.prop(p, "water_wave_height")
                box.prop(p, "water_wave_speed")
                box.prop(p, "water_foam")
            elif t == "GLASS":
                box.prop(p, "glass_ior")
                box.prop(p, "glass_tint")
                box.prop(p, "glass_roughness")
                box.prop(p, "glass_dispersion")
            elif t == "TRAP":
                box.label(text="Armadilhas ficam ocultas para jogadores", icon="HIDE_ON")
                box.prop(p, "trap_damage")
                box.prop(p, "trap_save_formula")
                box.prop(p, "trap_dc")
                box.prop(p, "trap_message")
                box.prop(p, "trap_sound")
                box.prop(p, "trap_vfx")
                box.prop(p, "trap_once")

        sp = context.scene.vtt_scene_ui
        box = layout.box()
        box.label(text="Cena VTT (importada inteira)", icon="SCENE_DATA")
        box.prop(sp, "scene_name")
        box.prop(sp, "sky_preset")
        row = box.row(align=True)
        row.prop(sp, "time_of_day")
        row.prop(sp, "indoor", text="Interno")
        row = box.row(align=True)
        row.prop(sp, "grid_size")
        row.prop(sp, "grid_unit", text="")
        box.prop(sp, "show_grid")
        box.prop(sp, "ambient")
        box.prop(sp, "fog_enabled")
        if sp.fog_enabled:
            row = box.row(align=True)
            row.prop(sp, "fog_density")
            row.prop(sp, "fog_color", text="")
        box.label(text="Cada objeto raiz vira um item editável no VTT", icon="INFO")
        box.label(text="Câmeras viram shots do Diretor (OBS)", icon="CAMERA_DATA")

        col = layout.column(align=True)
        col.operator("vtt.auto_mark", icon="SORTALPHA")
        col.operator("vtt.validate", icon="CHECKMARK")
        col.separator()
        col.operator("vtt.export_vttmap", icon="EXPORT")

        box = layout.box()
        box.label(text="Enviar direto para a mesa", icon="URL")
        box.prop(sp, "push_link", text="Link")
        row = box.row(align=True)
        row.prop(sp, "push_mode", text="")
        row.prop(sp, "push_selected", text="Selecionados")
        row = box.row(align=True)
        row.operator("vtt.push_test", icon="LINKED")
        row.operator("vtt.push", icon="EXPORT")


def _menu_export(self, _context):
    self.layout.operator(VTT_OT_export.bl_idname, text="VTT Engine Map (.vttmap)")


# ---------------------------------------------------------------------------
# Registro
# ---------------------------------------------------------------------------

CLASSES = (
    VTT_ObjectProps,
    VTT_SceneProps,
    VTT_OT_mark_selected,
    VTT_OT_copy_to_selected,
    VTT_OT_clear,
    VTT_OT_auto_mark,
    VTT_OT_validate,
    VTT_OT_export,
    VTT_OT_push_test,
    VTT_OT_push,
    VTT_PT_panel,
)


def register():
    for cls in CLASSES:
        bpy.utils.register_class(cls)
    bpy.types.Object.vtt_ui = PointerProperty(type=VTT_ObjectProps)
    bpy.types.Scene.vtt_scene_ui = PointerProperty(type=VTT_SceneProps)
    bpy.types.TOPBAR_MT_file_export.append(_menu_export)


def unregister():
    bpy.types.TOPBAR_MT_file_export.remove(_menu_export)
    del bpy.types.Object.vtt_ui
    del bpy.types.Scene.vtt_scene_ui
    for cls in reversed(CLASSES):
        bpy.utils.unregister_class(cls)


if __name__ == "__main__":
    register()
