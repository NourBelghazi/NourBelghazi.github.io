// GLSL translation of shaders/surface.hlsl. ENTRY names the pixel shader to run.

uniform mat4 viewProjection;
uniform vec3 cameraPosition;
uniform float reliefStrength;
uniform vec3 lightPosition;
uniform float lightIntensity;
uniform vec3 lightColor;
uniform float ambientIntensity;
uniform mat4 world;
uniform float shininess;
uniform float specularStrength;

#ifdef VERTEX

layout(location = 0) in vec3 inPosition;
layout(location = 1) in vec3 inNormal;
layout(location = 2) in vec2 inUv;
layout(location = 3) in vec4 inTangent;

out vec3 worldPosition;
out vec3 normal;
out vec2 uv;
out vec4 tangent;

void main() {
    vec4 position = world * vec4(inPosition, 1.0);
    gl_Position = viewProjection * position;
    // D3D12 depth goes from 0 to 1, OpenGL depth from -1 to 1.
    gl_Position.z = 2.0 * gl_Position.z - gl_Position.w;
    worldPosition = position.xyz;
    normal = normalize(mat3(world) * inNormal);
    uv = inUv;
    tangent = vec4(normalize(mat3(world) * inTangent.xyz), inTangent.w);
}

#else

uniform sampler2D baseColorTexture;
uniform sampler2D normalTexture;

in vec3 worldPosition;
in vec3 normal;
in vec2 uv;
in vec4 tangent;

out vec4 color;

vec3 bitangent() {
    return tangent.w * cross(normal, tangent.xyz);
}

vec3 mappedNormal() {
    vec3 stored = texture(normalTexture, uv).xyz * 2.0 - 1.0;
    vec3 local = stored * vec3(reliefStrength, reliefStrength, 1.0);
    return normalize(local.x * tangent.xyz + local.y * bitangent() + local.z * normal);
}

// Blinn-Phong: J. Blinn, "Models of Light Reflection for Computer Synthesized Pictures", 1977.
vec3 shade(vec3 surfaceNormal) {
    vec3 toLight = lightPosition - worldPosition;
    vec3 lightDirection = normalize(toLight);
    vec3 viewDirection = normalize(cameraPosition - worldPosition);
    vec3 halfway = normalize(lightDirection + viewDirection);

    vec3 irradiance = lightColor * lightIntensity / dot(toLight, toLight);
    float diffuse = clamp(dot(surfaceNormal, lightDirection), 0.0, 1.0);
    float specular = specularStrength *
                     pow(clamp(dot(surfaceNormal, halfway), 0.0, 1.0), shininess) * diffuse;

    vec3 baseColor = texture(baseColorTexture, uv).rgb;
    return baseColor * ambientIntensity + (baseColor * diffuse + specular) * irradiance;
}

vec3 displayUnchanged(vec3 value) {
    return mix(pow((value + 0.055) / 1.055, vec3(2.4)), value / 12.92,
               vec3(lessThanEqual(value, vec3(0.04045))));
}

vec3 showDirection(vec3 direction) {
    return displayUnchanged(normalize(direction) * 0.5 + 0.5);
}

vec3 litGeometryNormal() { return shade(normalize(normal)); }
vec3 litMappedNormal() { return shade(mappedNormal()); }
vec3 showGeometryNormal() { return showDirection(normal); }
vec3 showMappedNormal() { return showDirection(mappedNormal()); }
vec3 showTangent() { return showDirection(tangent.xyz); }
vec3 showBitangent() { return showDirection(bitangent()); }
vec3 showUv() { return displayUnchanged(vec3(fract(uv), 0.0)); }

void main() {
    color = vec4(ENTRY(), 1.0);
}

#endif
