// Reading the sRGB target gives linear values, but a canvas expects encoded ones. IEC 61966-2-1.
#ifdef VERTEX
void main() {
    vec2 corner = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
    gl_Position = vec4(corner, 0.0, 1.0);
}
#else
uniform sampler2D target;
out vec4 color;
void main() {
    vec3 linear = texelFetch(target, ivec2(gl_FragCoord.xy), 0).rgb;
    vec3 encoded = mix(1.055 * pow(linear, vec3(1.0 / 2.4)) - 0.055, linear * 12.92,
                       vec3(lessThanEqual(linear, vec3(0.0031308))));
    color = vec4(encoded, 1.0);
}
#endif
