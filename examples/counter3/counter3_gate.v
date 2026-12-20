// Generated generic 3-bit teaching counter.

module counter3_gate(clk, rst_n, q0, q1, q2);
  input clk;
  wire clk;
  input rst_n;
  wire rst_n;
  output q0;
  wire q0;
  output q1;
  wire q1;
  output q2;
  wire q2;
  wire carry2;
  wire d0;
  wire d1;
  wire d2;
  DCV_AND u_carry (
    .A(q1),
    .B(q0),
    .Y(carry2)
  );
  DCV_NOT u_inv (
    .A(q0),
    .Y(d0)
  );
  DCV_DFFR u_q0 (
    .CLK(clk),
    .D(d0),
    .Q(q0),
    .RST_N(rst_n)
  );
  DCV_DFFR u_q1 (
    .CLK(clk),
    .D(d1),
    .Q(q1),
    .RST_N(rst_n)
  );
  DCV_DFFR u_q2 (
    .CLK(clk),
    .D(d2),
    .Q(q2),
    .RST_N(rst_n)
  );
  DCV_XOR u_xor1 (
    .A(q1),
    .B(q0),
    .Y(d1)
  );
  DCV_XOR u_xor2 (
    .A(q2),
    .B(carry2),
    .Y(d2)
  );
endmodule

module DCV_AND(input wire A, B, output wire Y);
  assign Y = A & B;
endmodule
module DCV_DFFR(input wire D, CLK, RST_N, output reg Q);
  always @(posedge CLK or negedge RST_N) if (!RST_N) Q <= 1'b0; else Q <= D;
endmodule
module DCV_NOT(input wire A, output wire Y);
  assign Y = ~A;
endmodule
module DCV_XOR(input wire A, B, output wire Y);
  assign Y = A ^ B;
endmodule
