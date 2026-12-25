// Generic synthetic example for the top picker.
module helper(input logic a, output logic y);
  assign y = ~a;
endmodule
module example_a(input logic a, output logic y);
  helper u_helper(.a(a), .y(y));
endmodule
module example_b(input logic a, output logic y);
  assign y = a;
endmodule
